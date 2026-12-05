export const CATEGORIES = ["Treasuries", "Stocks", "ETFs", "Commodities", "Credit"] as const;
export type Category = (typeof CATEGORIES)[number];

/** One curated token. Every field comes from `src/data/tokens.json`. */
export interface Token {
  symbol: string;
  name: string;
  issuer: string;
  category: Category;
  underlying: string;
  /** Solana mint address, copied from the issuer source below. Never guessed. */
  mint: string;
  /** Page on the issuer's own site (docs, token registry, official addresses page) that lists this mint. */
  sourceUrl: string;
  sourceLabel: string;
}
