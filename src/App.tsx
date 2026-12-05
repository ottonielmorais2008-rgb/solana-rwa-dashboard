import { useCallback, useEffect, useMemo, useState } from "react";
import { TokenCard } from "./TokenCard";
import { fetchMints, type MintResult } from "./lib/mint";
import { createRpc } from "./lib/rpc";
import { TOKENS, countByCategory, filterTokens, isCategory } from "./lib/tokens";
import { CATEGORIES, type Category } from "./lib/types";

const SOURCE_URL = "https://github.com/ottonielmorais2008-rgb/solana-rwa-dashboard";
const rpc = createRpc();

type Filter = Category | "All";

function initialCategory(): Filter {
  const c = new URLSearchParams(window.location.search).get("category") ?? "";
  return isCategory(c) ? c : "All";
}

export function App() {
  const [category, setCategory] = useState<Filter>(initialCategory);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<MintResult[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [updated, setUpdated] = useState<Date | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetchMints(TOKENS, rpc);
    setResults(res);
    setUpdated(new Date());
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function pick(next: Filter) {
    setCategory(next);
    const url = new URL(window.location.href);
    if (next === "All") url.searchParams.delete("category");
    else url.searchParams.set("category", next);
    window.history.replaceState(null, "", url);
  }

  const counts = useMemo(() => countByCategory(TOKENS), []);
  const visible = useMemo(() => {
    const keep = new Set(filterTokens(TOKENS, { category, query }).map((t) => t.mint));
    const base: MintResult[] = results ?? TOKENS.map((token) => ({ token }));
    return base.filter((r) => keep.has(r.token.mint));
  }, [category, query, results]);

  const failed = results?.filter((r) => r.error === "rpc").length ?? 0;

  return (
    <main className="page">
      <header className="hero">
        <p className="eyebrow">Read-only · no wallet · no keys · no prices</p>
        <h1>Solana RWA Dashboard</h1>
        <p className="lede">
          A curated list of tokenized real-world assets and tokenized stocks on Solana. Every mint address is copied
          from the issuer's own page, and shown next to that source. Supply, authorities and recent transactions are
          read live from a public RPC.
        </p>
      </header>

      <section className="panel" aria-labelledby="who">
        <h2 id="who">Who is this for?</h2>
        <p className="muted">
          A dashboard that looks good is not enough without a real user in mind. This one is built for three jobs:
        </p>
        <ul className="audience">
          <li>
            <strong>Verifying a token is the official mint.</strong> Fake tokens can copy an official name and
            ticker (BlackRock warns about this on its own addresses page). Compare the address you were given with the
            one the issuer publishes, and follow the source link next to it.
          </li>
          <li>
            <strong>Comparing issuers.</strong> Ondo, xStocks, BlackRock, Superstate and Franklin Templeton all issue
            on Solana, some of them the same underlying (Apple, Tesla, the S&amp;P 500). See supply, who holds the mint
            and freeze authority, and which issuer controls are built in (pausable, allowlist, permanent delegate).
          </li>
          <li>
            <strong>Checking whether a token is alive.</strong> Open the latest transactions to see if a mint is
            still being used, with links to the explorer for the details.
          </li>
        </ul>
        <p className="muted small">
          Context from X: <a href="https://x.com/zinnresearch/status/2128932828159132013" target="_blank" rel="noreferrer">@zinnresearch</a>{" "}
          wrote “The universe of tokenized assets on Solana” and said they would one day have to build this into “a live
          website that shows transactions as they happen”. <a href="https://x.com/enltddd/status/2128353008220033432" target="_blank" rel="noreferrer">@enltddd</a>{" "}
          asked “who actually uses this next week?” and wrote “Rather kill a weak assumption on Day 2 than ship a
          pretty dashboard nobody opens on Day 15.”
        </p>
      </section>

      <section className="panel toolbar" aria-label="Filters">
        <fieldset className="chains">
          <legend>Category</legend>
          {(["All", ...CATEGORIES] as const).map((c) => (
            <label key={c} className={category === c ? "chip chip-on" : "chip"}>
              <input type="radio" name="category" value={c} checked={category === c} onChange={() => pick(c)} />
              {c} <span className="count">{counts[c]}</span>
            </label>
          ))}
        </fieldset>
        <div className="search">
          <label htmlFor="q">Search</label>
          <input
            id="q"
            type="text"
            autoComplete="off"
            spellCheck={false}
            placeholder="Symbol, issuer, underlying or mint"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div className="status small muted">
          {loading ? "Reading the chain…" : updated ? `Updated ${updated.toLocaleTimeString()}` : ""}{" "}
          <button type="button" onClick={() => void load()} disabled={loading}>Refresh</button>
        </div>
      </section>

      {failed > 0 && (
        <div className="banner banner-warn" role="status">
          The public RPC did not answer for {failed} of {TOKENS.length} tokens (usually a rate limit). The mint
          addresses and sources below are still correct. Press Refresh in a moment.
        </div>
      )}

      <p className="muted small" aria-live="polite">
        Showing {visible.length} of {TOKENS.length} tokens.
      </p>
      <div className="grid">
        {visible.map((r) => (
          <TokenCard key={r.token.mint} result={r} rpc={rpc} loading={loading} />
        ))}
      </div>
      {visible.length === 0 && <div className="panel muted">No token matches that filter.</div>}

      <footer className="muted small">
        <p>
          Mints come from issuer pages: Ondo token registry and docs, the xStocks products page, BlackRock's official
          token addresses, Superstate docs and Franklin Templeton's Benji contracts page. Each token links to its exact
          source, and the list is in <code>src/data/tokens.json</code>. The app only reads public data, never connects a
          wallet and shows no prices. Not financial advice, not an audit, and not affiliated with any issuer. Many of
          these tokens are restricted to eligible investors or regions.{" "}
          <a href={SOURCE_URL} target="_blank" rel="noreferrer">Source code</a>.
        </p>
      </footer>
    </main>
  );
}
