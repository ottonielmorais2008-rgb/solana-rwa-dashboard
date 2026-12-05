# Solana RWA Dashboard

**Live demo:** https://solana-rwa-dashboard.vercel.app
[![CI](https://github.com/ottonielmorais2008-rgb/solana-rwa-dashboard/actions/workflows/ci.yml/badge.svg)](https://github.com/ottonielmorais2008-rgb/solana-rwa-dashboard/actions/workflows/ci.yml)

![The Solana RWA Dashboard showing tokenized treasuries with their official mint, source, supply, authorities and latest transactions](docs/screenshot.png)

A read-only dashboard of 21 tokenized real-world assets and tokenized stocks on Solana. Each token shows its mint address next to the issuer page the address was copied from, plus live data read from a public RPC: supply, decimals, token program, whether a mint or freeze authority is set, the issuer controls built into the mint, and the latest transactions with explorer links.

There are no API keys, no wallet connection, no transactions and no prices. Nothing is signed or sent.

## Who is this for?

Two people on X asked the right question about this kind of project. [@enltddd](https://x.com/enltddd/status/2128353008220033432) asked "who actually uses this next week?" and wrote "Rather kill a weak assumption on Day 2 than ship a pretty dashboard nobody opens on Day 15." [@zinnresearch](https://x.com/zinnresearch/status/2128932828159132013) wrote "The universe of tokenized assets on Solana" and said they would one day have to build this into "a live website that shows transactions as they happen".

So this app is built for three jobs:

- **Verifying that a token is the official mint.** Fake tokens can copy an official name and ticker, and BlackRock warns about this on its own addresses page. Compare the address you were given with the one the issuer publishes.
- **Comparing issuers.** Ondo, xStocks, BlackRock, Superstate and Franklin Templeton all issue on Solana, and some of them issue the same underlying (Apple, Tesla, the S&P 500). Put supply, authorities and built-in controls side by side.
- **Checking whether a token is alive.** Open the latest transactions to see whether a mint is still in use.

## How the token list is sourced

**No mint address is guessed or taken from an aggregator.** Every address in [`src/data/tokens.json`](src/data/tokens.json) was copied from a page on the issuer's own site, and that page is recorded in the `sourceUrl` field of each token and shown on its card:

| Token | Issuer | Category | Source |
| --- | --- | --- | --- |
| BUIDL | BlackRock / Securitize | Treasuries | [BlackRock's official token addresses page](https://www.blackrock.com/corporate/compliance/scams-and-fraud/blackrock-token-addresses) |
| USDY | Ondo Finance | Treasuries | [Ondo docs, Smart Contract Addresses](https://docs.ondo.finance/addresses) |
| USTB | Superstate | Treasuries | [Superstate docs, Smart contracts (SVM)](https://docs.superstate.com/investors/smart-contracts) |
| BENJI | Franklin Templeton | Treasuries | [Franklin Templeton Benji contracts page](https://digitalassets.franklintempleton.com/benji/benji-contracts/) |
| SHYon | Ondo Finance | Treasuries | [Ondo token registry](https://docs.ondo.finance/partner-docs/tokens) |
| TLTon | Ondo Finance | Treasuries | [Ondo token registry](https://docs.ondo.finance/partner-docs/tokens) |
| AAPLon | Ondo Finance | Stocks | [Ondo token registry](https://docs.ondo.finance/partner-docs/tokens) |
| AAPLx | xStocks (Backed / Kraken) | Stocks | [xStocks products page](https://xstocks.fi/products) |
| TSLAon | Ondo Finance | Stocks | [Ondo token registry](https://docs.ondo.finance/partner-docs/tokens) |
| TSLAx | xStocks (Backed / Kraken) | Stocks | [xStocks products page](https://xstocks.fi/products) |
| NVDAon | Ondo Finance | Stocks | [Ondo token registry](https://docs.ondo.finance/partner-docs/tokens) |
| NVDAx | xStocks (Backed / Kraken) | Stocks | [xStocks products page](https://xstocks.fi/products) |
| COINx | xStocks (Backed / Kraken) | Stocks | [xStocks products page](https://xstocks.fi/products) |
| CRCLx | xStocks (Backed / Kraken) | Stocks | [xStocks products page](https://xstocks.fi/products) |
| SPYon | Ondo Finance | ETFs | [Ondo token registry](https://docs.ondo.finance/partner-docs/tokens) |
| SPYx | xStocks (Backed / Kraken) | ETFs | [xStocks products page](https://xstocks.fi/products) |
| QQQon | Ondo Finance | ETFs | [Ondo token registry](https://docs.ondo.finance/partner-docs/tokens) |
| QQQx | xStocks (Backed / Kraken) | ETFs | [xStocks products page](https://xstocks.fi/products) |
| IAUon | Ondo Finance | Commodities | [Ondo token registry](https://docs.ondo.finance/partner-docs/tokens) |
| 4GLDx | xStocks (Backed / Kraken) | Commodities | [xStocks products page](https://xstocks.fi/products) |
| JAAAx | xStocks (Backed / Kraken) | Credit | [xStocks products page](https://xstocks.fi/products) |

Each address was then read on-chain to confirm that it is a token mint, and for mints that carry on-chain metadata the symbol matches the one in the list. A unit test checks that every source URL is on an official issuer host, that mints are unique and well-formed, and that every captured mint account parses.

## Features

- **Category filter** (Treasuries, Stocks, ETFs, Commodities, Credit) with counts, a free-text search, and shareable links (`?category=Stocks`).
- **Live mint data** for all tokens in three `getMultipleAccounts` calls: supply (exact, from the raw integer), decimals, SPL Token or Token-2022, mint authority and freeze authority (set or disabled, with a link to the address).
- **Issuer controls** read from Token-2022 extensions: permanent delegate, transfer hook, pausable (and whether it is paused right now), accounts that start frozen, scaled balance multiplier, confidential transfers and close authority. Hover a chip for a plain explanation.
- **Latest transactions** on demand, five per token via `getSignaturesForAddress`, with Solscan and Solana Explorer links.
- **Graceful failures.** Two public endpoints are tried in order. A rate limit or outage on one moves to the next, and if both fail only the affected tokens show a notice and a Refresh button. The mint addresses and sources stay visible.

## How it works

1. `src/lib/rpc.ts` is a small JSON-RPC client over `fetch` that tries each keyless public endpoint in order (publicnode.com, then api.mainnet-beta.solana.com) and classifies rate limits.
2. `src/lib/mint.ts` turns parsed mint accounts into a typed `MintInfo`, applies the scaled-balance multiplier only once it is effective, and fetches recent signatures.
3. `src/lib/tokens.ts` loads the curated list and does filtering and search.
4. The browser talks to the RPC directly, so there is no backend.

## Tech

- React 19, TypeScript, Vite
- Vitest unit tests with a mocked RPC: endpoint fallback and rate limits, chunked reads and partial failure, extension parsing, the scaled multiplier timing, malformed accounts, list provenance, filters, and real mint accounts captured from the public RPC
- GitHub Actions: lint, typecheck, test and build on every push and pull request

```
src/data/tokens.json   The curated list: mint, issuer, category and the source URL of each token
src/lib/rpc.ts         Keyless public RPC client with fallback
src/lib/mint.ts        Mint parsing, issuer controls, recent transactions
src/lib/tokens.ts      Filtering, search and address checks
src/TokenCard.tsx      One token card
src/App.tsx            Page, filters and the "who is this for" section
tests/                 Vitest tests and captured mint accounts
```

## Limits

- It shows the current state only. It is not an audit and does not check reserves, legal status or whether a token can be bought where you live. Many of these tokens are restricted to eligible investors or regions.
- The list is curated, not complete. Ondo alone lists hundreds of stocks and ETFs.
- The scaled supply is an approximation (the raw supply times the multiplier), shown only when the issuer uses a multiplier other than 1.
- The latest transactions are whatever touches the mint address, so they include issuer operations such as mints and burns.
- It depends on public RPC nodes being reachable. They rate-limit, and the app says so when it happens.
- No prices are shown on purpose. This is an educational tool, not financial advice, and it is not affiliated with any issuer.

## Running it yourself

Requires Node.js 20.9+.

```bash
npm install
npm test
npm run dev
```

## License

The code is under the [MIT license](LICENSE).
