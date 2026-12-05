import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  fetchMints,
  fetchRecent,
  formatAmount,
  formatUnits,
  parseMintAccount,
  timeAgo,
} from "../src/lib/mint";
import type { Rpc } from "../src/lib/rpc";
import { TOKENS } from "../src/lib/tokens";
import type { Token } from "../src/lib/types";

const TOKEN_2022 = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
const TOKEN = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";

function account(owner: string, info: Record<string, unknown>, type = "mint") {
  return { owner, data: { parsed: { type, info } } };
}

const plain = account(TOKEN, {
  decimals: 6,
  supply: "6683548368190",
  mintAuthority: "AuthA",
  freezeAuthority: null,
});

const rich = account(TOKEN_2022, {
  decimals: 9,
  supply: "1480719770984",
  mintAuthority: "Minter",
  freezeAuthority: "Freezer",
  extensions: [
    { extension: "permanentDelegate", state: { delegate: "Del" } },
    { extension: "transferHook", state: {} },
    { extension: "confidentialTransferMint", state: {} },
    { extension: "mintCloseAuthority", state: {} },
    { extension: "pausableConfig", state: { paused: true } },
    { extension: "defaultAccountState", state: { accountState: "frozen" } },
    {
      extension: "scaledUiAmountConfig",
      state: { multiplier: "1", newMultiplier: "1.5", newMultiplierEffectiveTimestamp: 1000 },
    },
    { extension: "tokenMetadata", state: { name: "Apple (Ondo Tokenized)", symbol: "AAPLon" } },
  ],
});

describe("formatUnits and formatAmount", () => {
  it("places the decimal point exactly", () => {
    expect(formatUnits("6683548368190", 6)).toBe("6683548.36819");
    expect(formatUnits("5", 6)).toBe("0.000005");
    expect(formatUnits("1000000", 6)).toBe("1");
    expect(formatUnits("123", 0)).toBe("123");
  });

  it("groups thousands and trims the fraction", () => {
    expect(formatAmount("374475890.39")).toBe("374,475,890.39");
    expect(formatAmount("1480.719770984")).toBe("1,480.71");
    expect(formatAmount("12")).toBe("12");
    expect(formatAmount("5.001")).toBe("5");
  });
});

describe("parseMintAccount", () => {
  it("reads a plain SPL mint with no freeze authority", () => {
    const r = parseMintAccount("M", plain);
    expect(r).toMatchObject({
      info: {
        program: "spl-token",
        decimals: 6,
        supply: "6683548.36819",
        mintAuthority: "AuthA",
        freezeAuthority: null,
        controls: [],
      },
    });
  });

  it("reads Token-2022 extensions into issuer controls", () => {
    const r = parseMintAccount("M", rich, 2000);
    if (!("info" in r)) throw new Error("expected info");
    expect(r.info.program).toBe("token-2022");
    expect(r.info.controls).toEqual(
      expect.arrayContaining([
        "permanentDelegate",
        "transferHook",
        "confidentialTransfer",
        "mintCloseAuthority",
        "pausable",
        "defaultFrozen",
        "scaledUi",
      ]),
    );
    expect(r.info.paused).toBe(true);
    expect(r.info.name).toBe("Apple (Ondo Tokenized)");
    expect(r.info.onchainSymbol).toBe("AAPLon");
  });

  it("uses the new scaled multiplier only once it is effective", () => {
    const before = parseMintAccount("M", rich, 999);
    const after = parseMintAccount("M", rich, 1000);
    if (!("info" in before) || !("info" in after)) throw new Error("expected info");
    expect(before.info.scaledMultiplier).toBe("1");
    expect(after.info.scaledMultiplier).toBe("1.5");
    expect(after.info.scaledSupply).toBe("2221.08");
  });

  it("does not flag an initialized default account state", () => {
    const acc = account(TOKEN_2022, {
      decimals: 9,
      supply: "1",
      mintAuthority: null,
      freezeAuthority: null,
      extensions: [{ extension: "defaultAccountState", state: { accountState: "initialized" } }],
    });
    const r = parseMintAccount("M", acc);
    if (!("info" in r)) throw new Error("expected info");
    expect(r.info.controls).toEqual([]);
  });

  it("reports a missing account", () => {
    expect(parseMintAccount("M", null)).toEqual({ error: "not-found" });
  });

  it("rejects a token account, an unknown program and malformed data", () => {
    expect(parseMintAccount("M", account(TOKEN, { decimals: 6, supply: "1" }, "account"))).toEqual({
      error: "not-a-mint",
    });
    expect(parseMintAccount("M", account("SomeOtherProgram", { decimals: 6, supply: "1" }))).toEqual({
      error: "not-a-mint",
    });
    expect(parseMintAccount("M", account(TOKEN, { decimals: "6", supply: "1" }))).toEqual({ error: "not-a-mint" });
    expect(parseMintAccount("M", account(TOKEN, { decimals: 6, supply: "-1" }))).toEqual({ error: "not-a-mint" });
  });
});

const tok = (n: number): Token => ({
  symbol: `T${n}`,
  name: `Token ${n}`,
  issuer: "Issuer",
  category: "Stocks",
  underlying: "Thing",
  mint: `Mint${n}`,
  sourceUrl: "https://docs.ondo.finance/addresses",
  sourceLabel: "Docs",
});

describe("fetchMints", () => {
  it("reads in chunks of 10 accounts and keeps the order", async () => {
    const calls: number[] = [];
    const rpc: Rpc = {
      async call<T>(method: string, params: unknown[]) {
        expect(method).toBe("getMultipleAccounts");
        const keys = params[0] as string[];
        calls.push(keys.length);
        return { value: keys.map(() => plain) } as T;
      },
    };
    const tokens = Array.from({ length: 23 }, (_, i) => tok(i));
    const res = await fetchMints(tokens, rpc);
    expect(calls).toEqual([10, 10, 3]);
    expect(res.map((r) => r.token.symbol)).toEqual(tokens.map((t) => t.symbol));
    expect(res.every((r) => r.info?.supply === "6683548.36819")).toBe(true);
  });

  it("marks only the failed chunk when the RPC is rate limited", async () => {
    let n = 0;
    const rpc: Rpc = {
      async call<T>(_m: string, params: unknown[]) {
        n += 1;
        if (n === 2) throw new Error("429");
        return { value: (params[0] as string[]).map(() => plain) } as T;
      },
    };
    const res = await fetchMints(Array.from({ length: 25 }, (_, i) => tok(i)), rpc);
    expect(res.slice(0, 10).every((r) => r.info)).toBe(true);
    expect(res.slice(10, 20).every((r) => r.error === "rpc")).toBe(true);
    expect(res.slice(20).every((r) => r.info)).toBe(true);
  });

  it("flags a mint the RPC cannot find", async () => {
    const rpc: Rpc = { call: async <T,>() => ({ value: [null] }) as T };
    const [r] = await fetchMints([tok(1)], rpc);
    expect(r.error).toBe("not-found");
  });
});

describe("fetchRecent", () => {
  it("maps signatures, times and failures", async () => {
    let seen: unknown[] = [];
    const rpc: Rpc = {
      async call<T>(method: string, params: unknown[]) {
        expect(method).toBe("getSignaturesForAddress");
        seen = params;
        return [
          { signature: "sigA", blockTime: 1000, err: null },
          { signature: "sigB", blockTime: null, err: { InstructionError: [0, "Custom"] } },
          { blockTime: 5 },
        ] as T;
      },
    };
    const txs = await fetchRecent("MintX", rpc, 3);
    expect(seen).toEqual(["MintX", { limit: 3 }]);
    expect(txs).toEqual([
      { signature: "sigA", blockTime: 1000, failed: false },
      { signature: "sigB", blockTime: null, failed: true },
    ]);
  });

  it("lets the error through so the UI can show a retry", async () => {
    const rpc: Rpc = {
      call: async () => {
        throw new Error("busy");
      },
    };
    await expect(fetchRecent("MintX", rpc)).rejects.toThrow("busy");
  });
});

describe("timeAgo", () => {
  it("formats seconds, minutes, hours and days", () => {
    expect(timeAgo(995, 1000)).toBe("5s ago");
    expect(timeAgo(1000 - 125, 1000)).toBe("2 min ago");
    expect(timeAgo(1000 - 7300, 1000)).toBe("2 h ago");
    expect(timeAgo(1000 - 3 * 86400, 1000)).toBe("3 d ago");
    expect(timeAgo(null, 1000)).toBe("time unknown");
  });
});

describe("real mint accounts (captured from a public RPC, 2026-12-05)", () => {
  const fixtures = JSON.parse(readFileSync(new URL("./fixtures/mint-accounts.json", import.meta.url), "utf8")) as Record<
    string,
    Parameters<typeof parseMintAccount>[1]
  >;

  it("parses every curated token", () => {
    for (const token of TOKENS) {
      const r = parseMintAccount(token.mint, fixtures[token.mint], 1_796_400_000);
      expect("info" in r, token.symbol).toBe(true);
    }
  });

  it("matches the on-chain metadata symbol to the curated symbol where the mint has metadata", () => {
    for (const token of TOKENS) {
      const r = parseMintAccount(token.mint, fixtures[token.mint]);
      if (!("info" in r) || !r.info.onchainSymbol) continue;
      expect(r.info.onchainSymbol, token.symbol).toBe(token.symbol);
    }
  });

  it("reads BUIDL as a Token-2022 mint with a permanent delegate and a transfer hook", () => {
    const buidl = TOKENS.find((t) => t.symbol === "BUIDL")!;
    const r = parseMintAccount(buidl.mint, fixtures[buidl.mint]);
    if (!("info" in r)) throw new Error("expected info");
    expect(r.info.program).toBe("token-2022");
    expect(r.info.decimals).toBe(6);
    expect(r.info.controls).toEqual(expect.arrayContaining(["permanentDelegate", "transferHook"]));
  });

  it("reads USDY as a plain SPL token with both authorities set", () => {
    const usdy = TOKENS.find((t) => t.symbol === "USDY")!;
    const r = parseMintAccount(usdy.mint, fixtures[usdy.mint]);
    if (!("info" in r)) throw new Error("expected info");
    expect(r.info.program).toBe("spl-token");
    expect(r.info.controls).toEqual([]);
    expect(r.info.mintAuthority).not.toBeNull();
    expect(r.info.freezeAuthority).not.toBeNull();
  });
});
