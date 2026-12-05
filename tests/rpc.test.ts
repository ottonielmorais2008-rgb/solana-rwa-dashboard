import { describe, expect, it, vi } from "vitest";
import { RpcError, createRpc } from "../src/lib/rpc";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

describe("createRpc", () => {
  it("returns the result of the first endpoint that answers", async () => {
    const fetchMock = vi.fn(async () => json({ jsonrpc: "2.0", id: 1, result: 42 }));
    const rpc = createRpc(["https://a.example", "https://b.example"], fetchMock);
    await expect(rpc.call<number>("getSlot", [])).resolves.toBe(42);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("falls back to the next endpoint on a rate limit", async () => {
    const fetchMock = vi.fn(async (url: string) =>
      url === "https://a.example" ? json({ error: { message: "Too many requests" } }, 429) : json({ result: "ok" }),
    );
    const rpc = createRpc(["https://a.example", "https://b.example"], fetchMock);
    await expect(rpc.call<string>("getSlot", [])).resolves.toBe("ok");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("falls back on a JSON-RPC error body and on a network failure", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json({ error: { message: "Indexed requests require a personal token." } }))
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(json({ result: 7 }));
    const rpc = createRpc(["https://a", "https://b", "https://c"], fetchMock);
    await expect(rpc.call<number>("getSlot", [])).resolves.toBe(7);
  });

  it("throws a rate-limit error when every endpoint is limited", async () => {
    const fetchMock = vi.fn(async () => json({ error: { message: "Access forbidden" } }, 403));
    const rpc = createRpc(["https://a", "https://b"], fetchMock);
    await expect(rpc.call("getSlot", [])).rejects.toMatchObject({ name: "RpcError", kind: "rate-limit" });
  });

  it("throws a network error when nothing is reachable", async () => {
    const rpc = createRpc(["https://a"], async () => {
      throw new TypeError("offline");
    });
    const err = await rpc.call("getSlot", []).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(RpcError);
    expect((err as RpcError).kind).toBe("network");
  });

  it("treats an empty answer as a failure", async () => {
    const rpc = createRpc(["https://a"], async () => json({ jsonrpc: "2.0", id: 1 }));
    await expect(rpc.call("getSlot", [])).rejects.toMatchObject({ kind: "rpc" });
  });

  it("posts a JSON-RPC 2.0 request with the method and params", async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => json({ result: 1 }));
    await createRpc(["https://a"], fetchMock).call("getSignaturesForAddress", ["Mint", { limit: 5 }]);
    const init = fetchMock.mock.calls[0][1]!;
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toMatchObject({
      jsonrpc: "2.0",
      method: "getSignaturesForAddress",
      params: ["Mint", { limit: 5 }],
    });
  });
});
