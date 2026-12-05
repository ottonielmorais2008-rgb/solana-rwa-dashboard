import type { Rpc } from "./rpc";
import type { Token } from "./types";

export type TokenProgram = "spl-token" | "token-2022";

/** Token-2022 extensions that matter to someone checking who controls a token. */
export type Control =
  | "permanentDelegate"
  | "transferHook"
  | "pausable"
  | "defaultFrozen"
  | "scaledUi"
  | "confidentialTransfer"
  | "mintCloseAuthority";

export interface MintInfo {
  mint: string;
  program: TokenProgram;
  decimals: number;
  /** Raw supply in base units, as a decimal string. */
  supplyRaw: string;
  /** Supply in whole tokens (raw supply divided by 10^decimals), exact. */
  supply: string;
  mintAuthority: string | null;
  freezeAuthority: string | null;
  controls: Control[];
  paused: boolean;
  /** Only for the scaled-UI extension: the multiplier wallets apply to the raw balance. */
  scaledMultiplier?: string;
  /** Supply times the scaled-UI multiplier, rounded to 2 decimals, when it applies. */
  scaledSupply?: string;
  name?: string;
  onchainSymbol?: string;
}

export interface MintResult {
  token: Token;
  info?: MintInfo;
  error?: "not-found" | "not-a-mint" | "rpc";
}

const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";

export function formatUnits(raw: string, decimals: number): string {
  const digits = raw.padStart(decimals + 1, "0");
  const whole = digits.slice(0, digits.length - decimals);
  const frac = digits.slice(digits.length - decimals).replace(/0+$/, "");
  return frac === "" ? whole : `${whole}.${frac}`;
}

/** Group digits with thousands separators; keeps at most `maxFraction` decimals. */
export function formatAmount(plain: string, maxFraction = 2): string {
  const [whole, frac = ""] = plain.split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const cut = frac.slice(0, maxFraction).replace(/0+$/, "");
  return cut === "" ? grouped : `${grouped}.${cut}`;
}

interface ParsedExtension {
  extension: string;
  state?: Record<string, unknown>;
}

interface ParsedAccount {
  owner: string;
  data?: { parsed?: { type?: string; info?: Record<string, unknown> } };
}

const asString = (v: unknown): string | null => (typeof v === "string" ? v : null);

/** Turn one `getMultipleAccounts` (jsonParsed) entry into a MintInfo, or an error code. */
export function parseMintAccount(
  mint: string,
  account: ParsedAccount | null | undefined,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): { info: MintInfo } | { error: "not-found" | "not-a-mint" } {
  if (!account) return { error: "not-found" };
  const parsed = account.data?.parsed;
  const info = parsed?.info;
  if (parsed?.type !== "mint" || !info) return { error: "not-a-mint" };
  const program: TokenProgram | null =
    account.owner === TOKEN_PROGRAM ? "spl-token" : account.owner === TOKEN_2022_PROGRAM ? "token-2022" : null;
  const supplyRaw = asString(info.supply);
  const decimals = typeof info.decimals === "number" ? info.decimals : NaN;
  if (!program || supplyRaw === null || !/^\d+$/.test(supplyRaw) || !Number.isInteger(decimals)) {
    return { error: "not-a-mint" };
  }

  const extensions = (Array.isArray(info.extensions) ? info.extensions : []) as ParsedExtension[];
  const controls: Control[] = [];
  let paused = false;
  let scaledMultiplier: string | undefined;
  let name: string | undefined;
  let onchainSymbol: string | undefined;
  for (const ext of extensions) {
    const state = ext.state ?? {};
    switch (ext.extension) {
      case "permanentDelegate":
        controls.push("permanentDelegate");
        break;
      case "transferHook":
        controls.push("transferHook");
        break;
      case "mintCloseAuthority":
        controls.push("mintCloseAuthority");
        break;
      case "confidentialTransferMint":
        controls.push("confidentialTransfer");
        break;
      case "pausableConfig":
        controls.push("pausable");
        paused = state.paused === true;
        break;
      case "defaultAccountState":
        if (state.accountState === "frozen") controls.push("defaultFrozen");
        break;
      case "scaledUiAmountConfig": {
        controls.push("scaledUi");
        const effective = typeof state.newMultiplierEffectiveTimestamp === "number" ? state.newMultiplierEffectiveTimestamp : 0;
        const current = nowSeconds >= effective ? asString(state.newMultiplier) : asString(state.multiplier);
        scaledMultiplier = current ?? asString(state.multiplier) ?? undefined;
        break;
      }
      case "tokenMetadata":
        name = asString(state.name) ?? undefined;
        onchainSymbol = asString(state.symbol) ?? undefined;
        break;
      default:
        break;
    }
  }

  const supply = formatUnits(supplyRaw, decimals);
  const result: MintInfo = {
    mint,
    program,
    decimals,
    supplyRaw,
    supply,
    mintAuthority: asString(info.mintAuthority),
    freezeAuthority: asString(info.freezeAuthority),
    controls,
    paused,
    name,
    onchainSymbol,
  };
  if (scaledMultiplier !== undefined && Number.isFinite(Number(scaledMultiplier))) {
    result.scaledMultiplier = scaledMultiplier;
    result.scaledSupply = (Number(supply) * Number(scaledMultiplier)).toFixed(2);
  }
  return { info: result };
}

interface MultipleAccounts {
  value: Array<ParsedAccount | null>;
}

const CHUNK = 10; // the public RPC allows at most 10 accounts per getMultipleAccounts call

/** Read all mints with a handful of calls. A failed chunk marks only its own tokens. */
export async function fetchMints(tokens: readonly Token[], rpc: Rpc, now?: number): Promise<MintResult[]> {
  const out: MintResult[] = [];
  for (let i = 0; i < tokens.length; i += CHUNK) {
    const chunk = tokens.slice(i, i + CHUNK);
    try {
      const res = await rpc.call<MultipleAccounts>("getMultipleAccounts", [
        chunk.map((t) => t.mint),
        { encoding: "jsonParsed", commitment: "finalized" },
      ]);
      chunk.forEach((token, idx) => {
        const parsed = parseMintAccount(token.mint, res.value[idx], now);
        out.push("info" in parsed ? { token, info: parsed.info } : { token, error: parsed.error });
      });
    } catch {
      for (const token of chunk) out.push({ token, error: "rpc" });
    }
  }
  return out;
}

export interface RecentTx {
  signature: string;
  /** Unix seconds, when the RPC knows it. */
  blockTime: number | null;
  failed: boolean;
}

interface SignatureRow {
  signature?: unknown;
  blockTime?: unknown;
  err?: unknown;
}

export async function fetchRecent(mint: string, rpc: Rpc, limit = 5): Promise<RecentTx[]> {
  const rows = await rpc.call<SignatureRow[]>("getSignaturesForAddress", [mint, { limit }]);
  return rows
    .filter((r) => typeof r.signature === "string")
    .map((r) => ({
      signature: r.signature as string,
      blockTime: typeof r.blockTime === "number" ? r.blockTime : null,
      failed: r.err !== null && r.err !== undefined,
    }));
}

export function timeAgo(blockTime: number | null, nowSeconds: number = Math.floor(Date.now() / 1000)): string {
  if (blockTime === null) return "time unknown";
  const s = Math.max(0, nowSeconds - blockTime);
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}

export const CONTROL_LABELS: Record<Control, { label: string; help: string }> = {
  permanentDelegate: {
    label: "Permanent delegate",
    help: "A designated address can move or burn tokens in any holder's account.",
  },
  transferHook: {
    label: "Transfer hook",
    help: "Every transfer calls an extra program that can add rules or block it.",
  },
  pausable: {
    label: "Pausable",
    help: "The issuer can pause transfers, mints and burns for this token.",
  },
  defaultFrozen: {
    label: "Accounts start frozen",
    help: "New token accounts are frozen until the issuer approves them (an allowlist).",
  },
  scaledUi: {
    label: "Scaled balance",
    help: "Wallets multiply the raw balance by an issuer-set multiplier, so the displayed amount can differ from the raw one.",
  },
  confidentialTransfer: {
    label: "Confidential transfers",
    help: "The mint supports the Token-2022 confidential transfer extension.",
  },
  mintCloseAuthority: {
    label: "Close authority",
    help: "An address can close this mint account once supply is zero.",
  },
};
