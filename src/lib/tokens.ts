import raw from "../data/tokens.json";
import { CATEGORIES, type Category, type Token } from "./types";

export const TOKENS: readonly Token[] = raw as Token[];

const BASE58_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export function isSolanaAddress(value: string): boolean {
  return BASE58_ADDRESS.test(value);
}

export function isCategory(value: string): value is Category {
  return (CATEGORIES as readonly string[]).includes(value);
}

export interface Filter {
  category: Category | "All";
  query: string;
}

export function filterTokens(tokens: readonly Token[], filter: Filter): Token[] {
  const q = filter.query.trim().toLowerCase();
  return tokens.filter((t) => {
    if (filter.category !== "All" && t.category !== filter.category) return false;
    if (q === "") return true;
    return [t.symbol, t.name, t.issuer, t.underlying, t.mint].some((v) => v.toLowerCase().includes(q));
  });
}

export function countByCategory(tokens: readonly Token[]): Record<Category | "All", number> {
  const counts = { All: tokens.length } as Record<Category | "All", number>;
  for (const c of CATEGORIES) counts[c] = tokens.filter((t) => t.category === c).length;
  return counts;
}

export function shortAddress(address: string, head = 4, tail = 4): string {
  return address.length <= head + tail + 1 ? address : `${address.slice(0, head)}…${address.slice(-tail)}`;
}
