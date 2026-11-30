/**
 * Portfolio's reading: with a holding selected, its weight, its share of the portfolio's risk, where it ranks and
 * what it moves with; with nothing selected, the portfolio in a few sentences. Every number is interpolated from
 * the two responses the page holds (POST /risk/decomposition and POST /performance/analyze); a sentence whose
 * value is missing is dropped.
 */
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Caveats, Chips, Figures, Lineage, Method, Rail, RailHead, RailSection, Reading, nodeId } from "../../instrument";
import { fmtCurrency, fmtDate, fmtNum, fmtPct, fmtSignedPct } from "../../lib/format";
import type { Envelope } from "../../lib/types";
import { meanCorrelation, notesOf, peersOf, placed, rankOf, shape, type Corr } from "./model";
import type { DecompPosition, DecompositionOut, PerformanceOut } from "./types";

/** What the reading needs of a query: its data, and whether it is still loading or failed. */
export interface Read<T> {
  data: T | undefined;
  isLoading: boolean;
  error: { message: string } | null;
}

const neg = (v: number | null | undefined) => (v != null && v < 0 ? ("neg" as const) : undefined);
const rho = (v: number) => fmtNum(Math.abs(v) < 0.005 ? 0 : v, 2);
const level = (alpha: number) => fmtNum(alpha * 100, 0);
const words = (a: string[]) => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}`);
const usd = (v: number | null | undefined) => fmtCurrency(v, { compact: Math.abs(v ?? 0) >= 10_000, digits: Math.abs(v ?? 0) >= 10_000 ? 1 : 0 });
const REBALANCED: Record<string, string> = { daily: "rebalanced daily", weekly: "rebalanced weekly", monthly: "rebalanced monthly", quarterly: "rebalanced quarterly", annual: "rebalanced yearly", none: "bought and held" };

const STALE = "The portfolio's inputs changed after this was computed. Press RUN in the strip below to read the new one.";

function sourceLine(e: Envelope | undefined): ReactNode {
  const src = [...new Set((e?.provenance ?? []).map((p) => p.source).filter(Boolean))];
  const fetched = (e?.provenance ?? []).map((p) => p.fetched_at ?? "").sort().pop();
  if (!src.length) return undefined;
  return `source ${src.join(", ")}${fetched ? ` · fetched ${fetched.slice(0, 16).replace("T", " ")}Z` : ""}`;
}
const methodLines = (m: Record<string, unknown> | undefined): [string, ReactNode][] => Object.entries(m ?? {}).flatMap(([k, v]) => (typeof v === "string" ? [[k, v] as [string, ReactNode]] : []));

function HoldingReading({ p, d, perf, corr, pick, stale }: { p: DecompPosition; d: DecompositionOut; perf: PerformanceOut | undefined; corr: Corr; pick: (t: string) => void; stale: boolean }) {
  const rows = placed(d);
  const lvl = level(d.alpha);
  const peers = peersOf(corr, p.ticker);
  const gap = p.pct_var - p.weight;
  const byWeight = rankOf(rows, p.ticker, (x) => Math.abs(x.weight));
  const byRisk = rankOf(rows, p.ticker, (x) => x.pct_var);
  const beta = d.benchmark?.position_beta[p.ticker];
  const drifted = perf?.portfolio.ruined ? undefined : perf?.portfolio.current_weights?.[p.ticker];
  const notional = d.portfolio.notional;
  const caveats = notesOf(d).filter((n) => n.includes(p.ticker));

  return (
    <Rail>
      <RailHead id={`holding · ${nodeId.ticker(p.ticker)} · ${p.weight < 0 ? "short" : "long"}`} title={p.ticker} />
      <Figures
        items={[
          { label: "Weight", value: fmtPct(p.weight, 1) },
          { label: `Share of VaR ${lvl}`, value: fmtPct(p.pct_var, 1) },
          { label: "Share less weight", value: fmtPct(gap, 1, { signed: true }) },
        ]}
      />
      <Figures
        small
        items={[
          { label: "Vol ann", value: fmtPct(p.vol_annualized, 1) },
          { label: "Alone", value: fmtPct(p.standalone_var, 2) },
          { label: "In the book", value: fmtPct(p.component_var, 2) },
          { label: "If removed", value: fmtPct(p.incremental_var == null ? p.incremental_var : -p.incremental_var, 2, { signed: true }) },
        ]}
      />
      <RailSection title="Share of expected shortfall">
        <Figures
          small
          items={[
            { label: "Parametric", value: fmtPct(p.pct_es, 1) },
            { label: "Historical", value: fmtPct(p.hist_pct_es, 1) },
            ...(beta != null && d.benchmark ? [{ label: `Beta · ${d.benchmark.benchmark}`, value: fmtNum(beta, 2) }] : []),
          ]}
        />
      </RailSection>
      {peers.length > 0 && (
        <RailSection title="Moves most with">
          <Chips label="Moves most with" items={peers.slice(0, 6).map(([t, v]) => ({ key: t, label: t, note: rho(v), onClick: () => pick(t) }))} />
        </RailSection>
      )}
      <Reading
        paras={[
          stale && STALE,
          <>
            <b>{p.ticker}</b> is <b>{fmtPct(p.weight, 1)}</b> of the portfolio and carries <b>{fmtPct(p.pct_var, 1)}</b> of its {lvl}% {d.horizon}-day VaR.{" "}
            {p.pct_var < 0 ? (
              <>Its share is negative: it offsets risk the other holdings carry.</>
            ) : gap > 0 ? (
              <>That is {fmtPct(gap, 1)} more risk than weight, so it sits above the line.</>
            ) : gap < 0 ? (
              <>That is {fmtPct(-gap, 1)} less risk than weight, so it sits below the line.</>
            ) : (
              <>Its risk equals its weight, so it sits on the line.</>
            )}
          </>,
          rows.length > 1 && byWeight != null && byRisk != null && (
            <>
              Among the {rows.length} holdings it ranks <b>{byWeight}</b> by size and <b>{byRisk}</b> by share of risk. Its own volatility is {fmtPct(p.vol_annualized, 1)} a year.
            </>
          ),
          p.standalone_var != null && p.incremental_var != null && (
            <>
              Held alone at this weight it would put {fmtPct(p.standalone_var, 2)} of the portfolio at risk ({usd(p.standalone_var_usd)}). Inside the book it accounts for {fmtPct(p.component_var, 2)} ({usd(p.component_var_usd)}). Removing it would{" "}
              {p.incremental_var >= 0 ? "lower" : "raise"} the portfolio's VaR by {fmtPct(Math.abs(p.incremental_var), 2)} ({usd(Math.abs(p.incremental_var_usd))} on {usd(notional)}).
            </>
          ),
          drifted != null && perf && (
            <>
              At the end of the window on {fmtDate(perf.portfolio.end)}, after prices drifted, it was {fmtPct(drifted, 1)} of the book.
            </>
          ),
          beta != null && d.benchmark && (
            <>
              Its beta to {d.benchmark.benchmark} is <b>{fmtNum(beta, 2)}</b>; the portfolio's is {fmtNum(d.benchmark.portfolio_beta, 2)}.
            </>
          ),
          peers.length > 0 ? (
            <>
              Over the {d.portfolio.observations} sessions to {fmtDate(d.portfolio.end)} it moved most with {words(peers.slice(0, 3).map(([t, v]) => `${t} (${rho(v)})`))}
              {peers.length > 3 && (
                <>
                  , and least with {peers[peers.length - 1][0]} ({rho(peers[peers.length - 1][1])})
                </>
              )}
              .
            </>
          ) : (
            <>It is the only holding, so there is no correlation to tie it to another.</>
          ),
        ]}
      />
      <p className="in-open">
        <Link to={`/ticker/${encodeURIComponent(p.ticker)}`}>Open its chart →</Link>
      </p>
      <Lineage id={nodeId.ticker(p.ticker)} what={p.ticker} />
      <Caveats notes={caveats} />
      <Method source={sourceLine(d)} lines={methodLines(d.method)} />
    </Rail>
  );
}

function PageReading({ d, perf, corr, sel, stale }: { d: DecompositionOut; perf: Read<PerformanceOut>; corr: Corr; sel: string | null; stale: boolean }) {
  const s = shape(d);
  const lvl = level(d.alpha);
  const t = d.totals;
  const pf = perf.data;
  const ruined = pf?.portfolio.ruined;
  const sm = ruined ? undefined : pf?.summary;
  const rel = ruined ? undefined : pf?.relative;
  const mc = meanCorrelation(corr);
  const notes = [...notesOf(d), ...notesOf(pf)];
  return (
    <Rail>
      <RailHead id={`page · portfolio · ${s?.n ?? 0} holdings`} title={`Portfolio, ${fmtDate(d.portfolio.start, "month")} to ${fmtDate(d.portfolio.end, "month")}`} />
      {sm && (
        <Figures
          items={[
            { label: "CAGR", value: fmtSignedPct(sm.cagr, 1), tone: neg(sm.cagr) },
            { label: "Vol ann", value: fmtPct(sm.vol_ann, 1) },
            { label: "Sharpe", value: fmtNum(sm.sharpe, 2), tone: neg(sm.sharpe) },
          ]}
        />
      )}
      <Figures
        small
        items={[
          ...(sm ? [{ label: "Max DD", value: fmtPct(sm.max_drawdown, 1), tone: neg(sm.max_drawdown) }] : []),
          { label: `VaR ${lvl}`, value: fmtPct(t.parametric_var, 2) },
          { label: `ES ${lvl}`, value: fmtPct(t.parametric_es, 2) },
          { label: "Div ratio", value: fmtNum(t.diversification_ratio, 2) },
        ]}
      />
      <Reading
        paras={[
          stale && STALE,
          sel != null && (
            <>
              <b>{sel}</b> is selected, but it is not a holding of the portfolio that was last run, so this reads the whole portfolio.
            </>
          ),
          s && s.largest && (
            <>
              The portfolio holds <b>{s.n}</b> {s.n === 1 ? "position" : "positions"}
              {s.shorts > 0 && (
                <>
                  , {s.longs} long and {s.shorts} short
                </>
              )}{" "}
              on {usd(d.portfolio.notional)}. The largest is {s.largest.ticker} at {fmtPct(s.largest.weight, 1)}.
              {s.effective != null && s.n > 1 && <> Its weights are as concentrated as {fmtNum(s.effective, 1)} equal positions.</>}
            </>
          ),
          s && s.riskiest && (
            <>
              {s.riskiest.ticker} carries the most risk: <b>{fmtPct(s.riskiest.pct_var, 1)}</b> of the {lvl}% {d.horizon}-day VaR on a weight of {fmtPct(s.riskiest.weight, 1)}.
              {s.n > 1 && (
                <>
                  {" "}
                  {s.over} of {s.n} holdings carry more risk than weight; {fmtPct(s.toMove, 1)} of the risk would have to move for every share to equal its weight.
                </>
              )}
            </>
          ),
          <>
            The model puts the {lvl}% {d.horizon}-day VaR at <b>{fmtPct(t.parametric_var, 2)}</b> ({usd(t.parametric_var_usd)}) and the average loss beyond it at {fmtPct(t.parametric_es, 2)}. The window's own worst days put the VaR at {fmtPct(t.historical_var, 2)}. Holding these together rather than apart takes {fmtPct(t.diversification_benefit_var, 2)} off the summed stand-alone figures.
          </>,
          sm && pf && (
            <>
              From {fmtDate(sm.start)} to {fmtDate(sm.end)}, {REBALANCED[pf.portfolio.rebalance] ?? pf.portfolio.rebalance}, it compounded at <b>{fmtSignedPct(sm.cagr, 1)}</b> a year with {fmtPct(sm.vol_ann, 1)} volatility, a Sharpe ratio of {fmtNum(sm.sharpe, 2)}.
              {sm.max_drawdown != null && (
                <>
                  {" "}
                  Its deepest fall was {fmtPct(sm.max_drawdown, 1)}
                  {sm.max_drawdown_trough && <>, reaching bottom on {fmtDate(sm.max_drawdown_trough)}</>}.
                </>
              )}
            </>
          ),
          rel && pf?.portfolio.benchmark && rel.beta != null && (
            <>
              Against {pf.portfolio.benchmark} its beta is {fmtNum(rel.beta, 2)}
              {rel.alpha_ann != null && <> and its alpha {fmtSignedPct(rel.alpha_ann, 2)} a year</>}
              {rel.alpha_t != null && <> (t {fmtNum(rel.alpha_t, 2)})</>}.
            </>
          ),
          ruined && (
            <>
              The book returned {fmtSignedPct(ruined.return, 0)} on {fmtDate(ruined.date)} and lost all its equity in one day, so no compounded figure is stated here. The one-day risk figures above do not compound and still read.
            </>
          ),
          mc && (
            <>
              The holdings' average pairwise correlation is <b>{rho(mc.mean)}</b> across {mc.pairs} {mc.pairs === 1 ? "pair" : "pairs"}.
            </>
          ),
          perf.isLoading && !pf && <>The performance figures are still being read.</>,
          perf.error && !pf && <>The performance figures could not be read: {perf.error.message}.</>,
        ]}
      />
      <p className="in-dim">{sel == null ? "Nothing is selected. " : ""}Pick a holding, in the figure, in the strip or in a holdings table below, to light it everywhere and read it here.</p>
      <Caveats notes={notes} />
      <Method source={sourceLine(d)} lines={[...methodLines(d.method), ...methodLines(pf?.method).map(([k, v]) => [`performance ${k}`, v] as [string, ReactNode])]} />
    </Rail>
  );
}

/** The reading before there is a decomposition to read: empty, loading or failed, said plainly. */
function Waiting({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Rail>
      <RailHead id="page · portfolio" title={title} />
      <p className="in-dim">{children}</p>
    </Rail>
  );
}

export function PortfolioRail({ sel, empty, decomposition, performance, corr, pick, stale }: { sel: string | null; empty: boolean; decomposition: Read<DecompositionOut>; performance: Read<PerformanceOut>; corr: Corr; pick: (t: string) => void; stale: boolean }) {
  if (empty) return <Waiting title="No holdings">The portfolio has no holdings, so there is nothing to place. Press EDIT in the strip below, add holdings, then RUN.</Waiting>;
  const d = decomposition.data;
  if (!d) {
    if (decomposition.error) return <Waiting title="Risk decomposition unavailable">The risk decomposition could not be read: {decomposition.error.message}. The tabs below still show what they can.</Waiting>;
    return <Waiting title="Reading the portfolio">The risk decomposition is being computed. The figure and this reading appear when it returns.</Waiting>;
  }
  const p = sel ? placed(d).find((x) => x.ticker === sel) : undefined;
  return p ? <HoldingReading p={p} d={d} perf={performance.data} corr={corr} pick={pick} stale={stale} /> : <PageReading d={d} perf={performance} corr={corr} sel={sel} stale={stale} />;
}
