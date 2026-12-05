import { describe, expect, it } from "vitest";
import { TOKENS, countByCategory, filterTokens, isSolanaAddress, shortAddress } from "../src/lib/tokens";
import { CATEGORIES } from "../src/lib/types";

// Hosts of the issuers' own pages. A mint may only be sourced from one of these.
const OFFICIAL_SOURCE_HOSTS = new Set([
  "docs.ondo.finance",
  "xstocks.fi",
  "www.blackrock.com",
  "docs.superstate.com",
  "digitalassets.franklintempleton.com",
]);

describe("token list provenance", () => {
  it("has at least 20 tokens", () => {
    expect(TOKENS.length).toBeGreaterThanOrEqual(20);
  });

  it("uses unique, well-formed base58 mint addresses", () => {
    const mints = TOKENS.map((t) => t.mint);
    expect(new Set(mints).size).toBe(mints.length);
    for (const mint of mints) expect(isSolanaAddress(mint), mint).toBe(true);
  });

  it("records an https source URL on an official issuer host for every token", () => {
    for (const t of TOKENS) {
      const url = new URL(t.sourceUrl);
      expect(url.protocol, t.symbol).toBe("https:");
      expect(OFFICIAL_SOURCE_HOSTS.has(url.hostname), `${t.symbol} -> ${url.hostname}`).toBe(true);
      expect(t.sourceLabel.length, t.symbol).toBeGreaterThan(0);
    }
  });

  it("uses only known categories and fills every field", () => {
    for (const t of TOKENS) {
      expect(CATEGORIES).toContain(t.category);
      for (const key of ["symbol", "name", "issuer", "underlying", "mint"] as const) {
        expect(t[key].trim().length, `${t.symbol}.${key}`).toBeGreaterThan(0);
      }
    }
  });

  it("has at least one token in every category", () => {
    const counts = countByCategory(TOKENS);
    for (const c of CATEGORIES) expect(counts[c], c).toBeGreaterThan(0);
    expect(counts.All).toBe(TOKENS.length);
  });
});

describe("filterTokens", () => {
  it("filters by category", () => {
    const stocks = filterTokens(TOKENS, { category: "Stocks", query: "" });
    expect(stocks.length).toBeGreaterThan(0);
    expect(stocks.every((t) => t.category === "Stocks")).toBe(true);
  });

  it("returns everything for All with an empty query", () => {
    expect(filterTokens(TOKENS, { category: "All", query: "  " })).toHaveLength(TOKENS.length);
  });

  it("searches symbol, issuer, underlying and mint, ignoring case", () => {
    expect(filterTokens(TOKENS, { category: "All", query: "buidl" }).map((t) => t.symbol)).toContain("BUIDL");
    expect(filterTokens(TOKENS, { category: "All", query: "SUPERSTATE" }).map((t) => t.symbol)).toContain("USTB");
    expect(filterTokens(TOKENS, { category: "All", query: "tesla" }).map((t) => t.symbol)).toEqual(
      expect.arrayContaining(["TSLAon", "TSLAx"]),
    );
    const buidl = TOKENS.find((t) => t.symbol === "BUIDL")!;
    expect(filterTokens(TOKENS, { category: "All", query: buidl.mint })).toHaveLength(1);
  });

  it("combines category and query", () => {
    expect(filterTokens(TOKENS, { category: "Treasuries", query: "tesla" })).toHaveLength(0);
  });
});

describe("helpers", () => {
  it("shortens addresses", () => {
    expect(shortAddress("GyWgeqpy5GueU2YbkE8xqUeVEokCMMCEeUrfbtMw6phr")).toBe("GyWg…6phr");
    expect(shortAddress("abc")).toBe("abc");
  });

  it("rejects things that are not Solana addresses", () => {
    expect(isSolanaAddress("0x14c3abF95Cb9C93a8b82C1CdCB76D72Cb87b2d4c")).toBe(false);
    expect(isSolanaAddress("")).toBe(false);
    expect(isSolanaAddress("O0Il" + "1".repeat(30))).toBe(false);
  });
});
