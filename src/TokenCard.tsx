import { useState } from "react";
import {
  CONTROL_LABELS,
  fetchRecent,
  formatAmount,
  timeAgo,
  type MintResult,
  type RecentTx,
} from "./lib/mint";
import { explorerAddress, explorerTx, solscanAccount, solscanToken, solscanTx } from "./lib/explorer";
import type { Rpc } from "./lib/rpc";
import { shortAddress } from "./lib/tokens";

type TxState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; txs: RecentTx[] };

function Authority({ label, value, pending }: { label: string; value: string | null | undefined; pending: boolean }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        {value === undefined ? (
          pending ? "…" : "–"
        ) : value === null ? (
          <span className="badge badge-ok">None (disabled)</span>
        ) : (
          <>
            <span className="badge badge-warn">Set</span>{" "}
            <a href={solscanAccount(value)} target="_blank" rel="noreferrer" title={value}>
              <code>{shortAddress(value)}</code>
            </a>
          </>
        )}
      </dd>
    </div>
  );
}

export function TokenCard({ result, rpc, loading }: { result: MintResult; rpc: Rpc; loading: boolean }) {
  const { token, info, error } = result;
  const [tx, setTx] = useState<TxState>({ status: "idle" });
  const [copied, setCopied] = useState(false);

  async function loadTxs() {
    setTx({ status: "loading" });
    try {
      setTx({ status: "ready", txs: await fetchRecent(token.mint, rpc, 5) });
    } catch {
      setTx({ status: "error" });
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(token.mint);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard can be blocked. The full address is still selectable on the page.
    }
  }

  return (
    <article className="panel token" aria-labelledby={`t-${token.symbol}`}>
      <header className="token-head">
        <div>
          <h3 id={`t-${token.symbol}`}>{token.symbol}</h3>
          <p className="muted small">{token.name}</p>
        </div>
        <span className="badge badge-info">{token.category}</span>
      </header>

      <p className="small meta">
        <strong>{token.issuer}</strong> · tracks {token.underlying}
      </p>

      <div className="mint">
        <p className="label">Mint address</p>
        <code className="break">{token.mint}</code>
        <div className="mint-links small">
          <button type="button" className="link" onClick={copy}>
            {copied ? "Copied" : "Copy"}
          </button>
          <a href={solscanToken(token.mint)} target="_blank" rel="noreferrer">Solscan</a>
          <a href={explorerAddress(token.mint)} target="_blank" rel="noreferrer">Solana Explorer</a>
        </div>
        <p className="small source">
          Source:{" "}
          <a href={token.sourceUrl} target="_blank" rel="noreferrer">{token.sourceLabel}</a>
        </p>
      </div>

      {error && (
        <div className="banner banner-warn" role="status">
          {error === "rpc"
            ? "Could not read this mint from the public RPC right now (rate limit or outage). Use Refresh to try again."
            : error === "not-found"
              ? "The RPC found no account at this address. Do not trust this entry until it is checked against the source."
              : "This address is not a token mint. Do not trust this entry."}
        </div>
      )}

      <dl className="facts">
        <div>
          <dt>Supply</dt>
          <dd>{info ? formatAmount(info.supply) : loading ? "…" : "–"}</dd>
          {info?.scaledSupply && info.scaledMultiplier && Number(info.scaledMultiplier) !== 1 && (
            <dd className="muted small">
              ≈ {formatAmount(info.scaledSupply)} as wallets show it (×{info.scaledMultiplier})
            </dd>
          )}
        </div>
        <div>
          <dt>Decimals</dt>
          <dd>{info ? info.decimals : loading ? "…" : "–"}</dd>
        </div>
        <div>
          <dt>Token program</dt>
          <dd>{info ? (info.program === "token-2022" ? "Token-2022" : "SPL Token") : loading ? "…" : "–"}</dd>
        </div>
        <Authority label="Mint authority" value={info?.mintAuthority} pending={loading} />
        <Authority label="Freeze authority" value={info?.freezeAuthority} pending={loading} />
      </dl>

      {info && info.controls.length > 0 && (
        <ul className="controls" aria-label="Issuer controls built into the mint">
          {info.controls.map((c) => (
            <li key={c} className={c === "pausable" && info.paused ? "chip-alert" : ""} title={CONTROL_LABELS[c].help}>
              {CONTROL_LABELS[c].label}
              {c === "pausable" && (info.paused ? ": PAUSED" : ": not paused")}
            </li>
          ))}
        </ul>
      )}

      <div className="tx">
        {tx.status === "idle" && (
          <button type="button" onClick={loadTxs}>Show latest transactions</button>
        )}
        {tx.status === "loading" && <p className="muted small">Loading transactions…</p>}
        {tx.status === "error" && (
          <div className="banner banner-warn" role="status">
            Could not load transactions (public RPC busy).{" "}
            <button type="button" className="link" onClick={loadTxs}>Try again</button>
          </div>
        )}
        {tx.status === "ready" && (
          <>
            <p className="label">Latest transactions that touch this mint</p>
            {tx.txs.length === 0 ? (
              <p className="muted small">No transactions found.</p>
            ) : (
              <ul className="txlist">
                {tx.txs.map((t) => (
                  <li key={t.signature}>
                    <a href={solscanTx(t.signature)} target="_blank" rel="noreferrer" title={t.signature}>
                      <code>{shortAddress(t.signature, 6, 6)}</code>
                    </a>
                    <span className="muted small">
                      {timeAgo(t.blockTime)}
                      {t.failed ? " · failed" : ""} ·{" "}
                      <a href={explorerTx(t.signature)} target="_blank" rel="noreferrer">Explorer</a>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </article>
  );
}
