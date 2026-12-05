/**
 * A tiny JSON-RPC client for keyless public Solana endpoints.
 * Endpoints are tried in order. A rate limit or an outage on one moves on to the next.
 */
export type RpcErrorKind = "rate-limit" | "network" | "rpc";

export class RpcError extends Error {
  readonly kind: RpcErrorKind;
  constructor(kind: RpcErrorKind, message: string) {
    super(message);
    this.name = "RpcError";
    this.kind = kind;
  }
}

export interface Rpc {
  call<T>(method: string, params: unknown[]): Promise<T>;
}

export const PUBLIC_ENDPOINTS: readonly string[] = [
  "https://solana-rpc.publicnode.com",
  "https://api.mainnet-beta.solana.com",
];

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

interface JsonRpcResponse<T> {
  result?: T;
  error?: { code?: number; message?: string };
}

function classify(status: number, message: string): RpcErrorKind {
  const m = message.toLowerCase();
  if (status === 429 || status === 403 || m.includes("rate") || m.includes("too many") || m.includes("personal token")) {
    return "rate-limit";
  }
  return "rpc";
}

export function createRpc(
  endpoints: readonly string[] = PUBLIC_ENDPOINTS,
  fetchImpl: FetchLike = (input, init) => fetch(input, init),
  timeoutMs = 12_000,
): Rpc {
  return {
    async call<T>(method: string, params: unknown[]): Promise<T> {
      let last: RpcError = new RpcError("network", "No RPC endpoint is configured.");
      for (const url of endpoints) {
        try {
          const res = await fetchImpl(url, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
            signal: AbortSignal.timeout(timeoutMs),
          });
          let body: JsonRpcResponse<T> | undefined;
          try {
            body = (await res.json()) as JsonRpcResponse<T>;
          } catch {
            body = undefined;
          }
          if (!res.ok) {
            last = new RpcError(classify(res.status, body?.error?.message ?? ""), `HTTP ${res.status} from the RPC.`);
            continue;
          }
          if (body?.error) {
            last = new RpcError(classify(res.status, body.error.message ?? ""), body.error.message ?? "RPC error.");
            continue;
          }
          if (body === undefined || body.result === undefined) {
            last = new RpcError("rpc", "The RPC returned an empty answer.");
            continue;
          }
          return body.result;
        } catch {
          last = new RpcError("network", "Could not reach the public RPC.");
        }
      }
      throw last;
    },
  };
}
