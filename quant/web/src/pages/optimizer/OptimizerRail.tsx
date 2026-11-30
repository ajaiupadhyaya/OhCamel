/**
 * The Optimizer's reading: with a candidate portfolio or an asset selected, what it is, what the model expects of it,
 * where it ranks and how it differs from the others; with nothing selected, the run in a few sentences. Every number
 * is interpolated from the responses the page already holds; a sentence whose value is missing is dropped.
 */
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Caveats, Chips, Figures, Lineage, Method, Rail, RailHead, RailSection, Reading, nodeId } from "../../instrument";
import type { Envelope } from "../../lib/types";
import { fmtDate, fmtNum, fmtPct, fmtSignedPct } from "../../lib/format";
import { COV_CODE, RETURNS_CODE } from "./info";
import { bestSharpe, biggestMove, holders, holdings, isCandidateId, limits, rankOf, type Asset, type Candidate } from "./model";
import type { FrontierOut, MethodName, OptimizeOut } from "./types";

export type RailTab = "allocation" | "frontier" | "backtest";

export interface RailProps {
  sel: string | null;
  cands: Candidate[];
  assets: Asset[];
  opt?: OptimizeOut;
  frontier?: FrontierOut;
  /** The current holdings restricted to the universe (the same weights the Allocation table's CURRENT column shows). */
  current: Record<string, number> | null;
  currentSource: string;
  /** Why there is nothing to read yet, in plain words; undefined when the optimiser has answered. */
  state?: string;
  /** Why the frontier and the other methods are absent, when they are. */
  frontierState?: string;
  pick: (id: string) => void;
  openTab: (tab: RailTab) => void;
  setMethod: (m: MethodName) => void;
  activeMethod: MethodName;
}

const words = (a: string[]) => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}`);
const notesOf = (o: Envelope | undefined): string[] => (!o?.notes ? [] : Array.isArray(o.notes) ? o.notes : [o.notes]);
const w1 = (v: number | null | undefined) => fmtPct(v, 1);

function sourceLine(o: Envelope | undefined): ReactNode {
  const src = [...new Set((o?.provenance ?? []).map((p) => p.source).filter(Boolean))];
  const fetched = (o?.provenance ?? []).map((p) => p.fetched_at ?? "").sort().pop();
  if (!src.length) return undefined;
  return `source ${src.join(", ")}${fetched ? ` · fetched ${fetched.slice(0, 16).replace("T", " ")}Z` : ""}`;
}

function methodLines(opt: OptimizeOut | undefined, frontier: FrontierOut | undefined): [string, ReactNode][] {
  const out: [string, ReactNode][] = [];
  if (opt?.method?.reference) out.push(["method", opt.method.reference]);
  if (opt?.covariance?.reference) out.push(["covariance", opt.covariance.reference]);
  if (opt?.expected_returns?.reference) out.push(["expected returns", opt.expected_returns.reference]);
  for (const k of ["frontier", "cml"]) {
    const v = frontier?.method?.[k];
    if (typeof v === "string") out.push([k, v]);
  }
  return out;
}

const TITLE: Record<Candidate["kind"], (c: Candidate) => string> = {
  chosen: (c) => `${c.title ?? c.code}, the chosen portfolio`,
  current: () => "Current portfolio",
  tangency: () => "Tangency portfolio",
  gmv: () => "Global minimum variance",
  method: (c) => c.title ?? c.code,
};

function whatItIs(c: Candidate, currentSource: string): ReactNode {
  if (c.kind === "chosen") return <>These are the weights the optimiser returned for the method and inputs set on this page.</>;
  if (c.kind === "current") return <>These are the current holdings ({currentSource}), valued with the same estimates as every other portfolio here.</>;
  if (c.kind === "tangency") return <>This is the point on the frontier with the highest Sharpe the constraints allow. The capital market line runs through it.</>;
  if (c.kind === "gmv") return <>This is the lowest-volatility portfolio the constraints allow: the left end of the frontier.</>;
  return <>This is what {c.title ?? c.code} would hold with the same universe, estimates and constraints.</>;
}

function CandidateReading({ c, p }: { c: Candidate; p: RailProps }) {
  const held = holdings(c.weights);
  const n = p.opt?.universe.tickers.length ?? p.frontier?.universe.tickers.length;
  const bySharpe = rankOf(p.cands, c.id, "sharpe");
  const byVol = rankOf(p.cands, c.id, "vol", true);
  const chosen = p.cands.find((x) => x.kind === "chosen");
  const current = p.cands.find((x) => x.kind === "current");
  const vsCurrent = c.kind !== "current" ? biggestMove(c.weights, current?.weights ?? p.current) : null;
  const vsChosen = c.kind !== "chosen" && chosen ? biggestMove(c.weights, chosen.weights) : null;
  const moved = (m: NonNullable<ReturnType<typeof biggestMove>>, base: string) => (
    <>
      Against {base}, the weight it moves most is <b>{m.move.ticker}</b>: from {w1(m.move.from)} to {w1(m.move.to)}, {fmtSignedPct(m.move.diff, 1)}. Getting from one to the other turns over {fmtPct(m.turnover, 0)} of the portfolio one way.
    </>
  );
  const caveats = c.kind === "chosen" ? (p.opt?.result.notes ?? []) : c.kind === "current" ? [] : notesOf(p.frontier);

  return (
    <Rail>
      <RailHead id={`portfolio · ${c.code.toLowerCase()}${n != null ? ` · ${n} assets` : ""}`} title={TITLE[c.kind](c)} />
      <Figures
        items={[
          { label: "Exp return", value: fmtSignedPct(c.ret, 1), tone: c.ret != null && c.ret < 0 ? "neg" : undefined },
          { label: "Volatility", value: fmtPct(c.vol, 1) },
          { label: "Sharpe", value: fmtNum(c.sharpe, 2), tone: c.sharpe != null && c.sharpe < 0 ? "neg" : undefined },
        ]}
      />
      {held.length > 0 && (
        <RailSection title="Largest weights">
          <Chips label="Largest weights" items={held.slice(0, 6).map(([t, w]) => ({ key: t, label: t, note: w1(w), onClick: () => p.pick(t), title: `Select ${t}` }))} />
        </RailSection>
      )}
      <Reading
        paras={[
          whatItIs(c, p.currentSource),
          c.error != null && <>The optimiser could not solve it, so it has no place on the figure.</>,
          c.ret != null && c.vol != null ? (
            <>
              The model expects <b>{fmtSignedPct(c.ret, 1)}</b> a year from it at <b>{fmtPct(c.vol, 1)}</b> volatility
              {c.sharpe != null && (
                <>
                  , a Sharpe of <b>{fmtNum(c.sharpe, 2)}</b>
                </>
              )}
              . These are the model's own estimates from the window that chose the weights, not a track record.
            </>
          ) : (
            c.error == null && c.vol != null && <>Its volatility is {fmtPct(c.vol, 1)}. It has no expected return here, so it has no place on the figure.</>
          ),
          held.length > 0 && (
            <>
              It holds {held.length}
              {n != null && <> of the {n} assets</>}. The largest {held.length > 1 ? "weights are" : "weight is"} {words(held.slice(0, 3).map(([t, w]) => `${t} (${w1(w)})`))}.
            </>
          ),
          bySharpe && bySharpe.of > 1 && (
            <>
              Among the {bySharpe.of} portfolios here with a Sharpe it ranks <b>{bySharpe.rank}</b>
              {byVol && byVol.of > 1 && (
                <>
                  , and <b>{byVol.rank}</b> of {byVol.of} from the lowest volatility
                </>
              )}
              .
            </>
          ),
          vsCurrent && moved(vsCurrent, "the current portfolio"),
          vsChosen && moved(vsChosen, "the chosen portfolio"),
          c.kind !== "chosen" && c.kind !== "current" && chosen && c.weights && !vsChosen && <>It holds the same weights as the chosen portfolio.</>,
        ]}
      />
      <Chips
        label="Where it is in the ledger"
        items={[
          ...(c.kind === "chosen" ? [{ key: "alloc", label: "Its weights: Allocation", onClick: () => p.openTab("allocation") }] : []),
          { key: "frontier", label: "Its row: Frontier", onClick: () => p.openTab("frontier") },
          ...(c.method ? [{ key: "backtest", label: "Its test: Backtest", onClick: () => p.openTab("backtest") }] : []),
          ...(c.kind === "method" && c.method && c.method !== p.activeMethod ? [{ key: "use", label: "Set as the method", onClick: () => p.setMethod(c.method as MethodName), title: "Solve this method as the chosen portfolio" }] : []),
        ]}
      />
      <Caveats notes={c.error != null ? [c.error, ...caveats] : caveats} />
      <Method source={sourceLine(c.kind === "chosen" || c.kind === "current" ? p.opt : p.frontier)} lines={methodLines(p.opt, p.frontier)} />
    </Rail>
  );
}

function AssetReading({ a, ticker, p }: { a: Asset | undefined; ticker: string; p: RailProps }) {
  const row = p.opt?.allocation.find((x) => x.ticker === ticker);
  const n = p.opt?.universe.tickers.length;
  const chosen = p.cands.find((x) => x.kind === "chosen");
  const rank = chosen ? holdings(chosen.weights).findIndex(([t]) => t === ticker) : -1;
  const cur = p.current ? (p.current[ticker] ?? 0) : null;
  const held = holders(p.cands, ticker);
  const withWeights = p.cands.filter((c) => c.weights).length;
  const model = p.opt ? RETURNS_CODE[p.opt.expected_returns.model] : undefined;
  const caveats = notesOf(p.opt).filter((note) => note.includes(ticker));

  return (
    <Rail>
      <RailHead id={`series · ${nodeId.ticker(ticker)}${n != null ? ` · universe of ${n}` : ""}`} title={ticker} />
      <Figures
        items={[
          { label: "Exp return", value: fmtSignedPct(a?.ret, 1), tone: a?.ret != null && a.ret < 0 ? "neg" : undefined },
          { label: "Volatility", value: fmtPct(a?.vol, 1) },
          { label: "Weight", value: w1(row?.weight) },
        ]}
      />
      {held.length > 0 && (
        <RailSection title="Held by">
          <Chips label="Held by" items={held.slice(0, 8).map(([c, w]) => ({ key: c.id, label: c.code, note: w1(w), onClick: () => p.pick(c.id), title: `Select ${c.code}` }))} />
        </RailSection>
      )}
      <Reading
        paras={[
          a?.ret != null && a.vol != null && (
            <>
              The model expects <b>{fmtSignedPct(a.ret, 1)}</b> a year from {ticker}
              {model && <> under {model}</>} at <b>{fmtPct(a.vol, 1)}</b> volatility
              {a.sharpe != null && <>, a Sharpe of {fmtNum(a.sharpe, 2)} on its own</>}.{a.historical != null && <> Its historical mean over the window is {fmtSignedPct(a.historical, 1)}.</>}
            </>
          ),
          row != null && (
            <>
              The chosen portfolio gives it <b>{w1(row.weight)}</b>, and it carries {w1(row.risk_contribution_pct)} of that portfolio's risk.
              {rank >= 0 && n != null && (
                <>
                  {" "}
                  It is weight number {rank + 1} of {n}.
                </>
              )}
            </>
          ),
          row != null && cur != null && (
            <>
              The current portfolio holds {w1(cur)}, so the trade is {fmtSignedPct(row.weight - cur, 1)}.
            </>
          ),
          withWeights > 1 &&
            (held.length > 0 ? (
              <>
                {held.length} of the {withWeights} portfolios here hold it. {held[0][0].code} holds the most, {w1(held[0][1])}
                {held.length > 1 && (
                  <>
                    ; {held[held.length - 1][0].code} the least, {w1(held[held.length - 1][1])}
                  </>
                )}
                .
              </>
            ) : (
              <>None of the {withWeights} portfolios here holds it.</>
            )),
          a == null && row == null && <>The optimiser's response has no figures for {ticker}: it is not in the universe that was solved.</>,
        ]}
      />
      <p className="in-open">
        <Link to={`/ticker/${encodeURIComponent(ticker)}`}>Open its chart →</Link>
      </p>
      <Lineage id={nodeId.ticker(ticker)} what={ticker} />
      <Caveats notes={caveats} />
      <Method source={sourceLine(p.opt ?? p.frontier)} lines={methodLines(p.opt, undefined)} />
    </Rail>
  );
}

function RunReading({ p }: { p: RailProps }) {
  const d = p.opt;
  if (!d)
    return (
      <Rail>
        <RailHead id="page · optimizer" title="Optimizer" />
        <Reading paras={[p.state ?? "The optimiser has not answered yet."]} />
      </Rail>
    );
  const u = d.universe;
  const r = d.result;
  const lim = limits(d.method?.constraints);
  const best = bestSharpe(p.cands);
  const withSharpe = p.cands.filter((c) => c.sharpe != null).length;
  const held = holdings(r.weights);
  const rf = d.risk_free;
  return (
    <Rail>
      <RailHead id={`page · optimizer · ${u.tickers.length} assets`} title={`${d.method?.label ?? r.method}, ${u.tickers.length} assets`} />
      <Figures
        items={[
          { label: "Exp return", value: fmtSignedPct(r.expected_return, 1), tone: r.expected_return != null && r.expected_return < 0 ? "neg" : undefined },
          { label: "Volatility", value: fmtPct(r.volatility, 1) },
          { label: "Sharpe", value: fmtNum(r.sharpe, 2), tone: r.sharpe != null && r.sharpe < 0 ? "neg" : undefined },
        ]}
      />
      <Reading
        paras={[
          <>
            The universe is <b>{u.tickers.length} assets</b> over {fmtNum(u.observations, 0)} trading days, {fmtDate(u.start)} to {fmtDate(u.end)}. The method is <b>{d.method?.label ?? r.method}</b>, on the {COV_CODE[d.covariance.estimator] ?? d.covariance.estimator} covariance and {RETURNS_CODE[d.expected_returns.model] ?? d.expected_returns.model} expected returns.
          </>,
          lim && lim.min != null && lim.max != null && (
            <>
              Each weight is held between {fmtPct(lim.min, 0)} and {fmtPct(lim.max, 0)}
              {lim.bounded.length > 0 && <>, with separate bounds on {words(lim.bounded)}</>}
              {lim.gross != null && <>, gross exposure at most {fmtPct(lim.gross, 0)}</>}
              {lim.turnover != null && <>, and turnover from the current holdings at most {fmtPct(lim.turnover, 0)}</>}.
              {rf.source != null && rf.annual != null && (
                <>
                  {" "}
                  The risk-free rate is {fmtPct(rf.annual, 2)}
                  {rf.source === "user" ? ", set by hand" : rf.series ? `, from ${rf.series}` : ""}.
                </>
              )}
            </>
          ),
          held.length > 0 && (
            <>
              The chosen portfolio holds {held.length} of them, most in {words(held.slice(0, 3).map(([t, w]) => `${t} (${w1(w)})`))}
              {r.effective_bets != null && <>, which the model counts as {fmtNum(r.effective_bets, 1)} effective bets</>}.
            </>
          ),
          best && withSharpe > 1 ? (
            <>
              Of the {withSharpe} portfolios on the figure with a Sharpe, <b>{best.kind === "chosen" ? "the chosen one" : best.code}</b> has the highest at <b>{fmtNum(best.sharpe, 2)}</b>
              {best.kind !== "chosen" && r.sharpe != null && <>, against {fmtNum(r.sharpe, 2)} for the chosen one</>}. All of these are the model's own estimates, not a track record: the out-of-sample test is on the Backtest tab.
            </>
          ) : (
            p.frontierState != null && <>{p.frontierState}</>
          ),
        ]}
      />
      <p className="in-dim">
        {p.sel != null && !isCandidateId(p.sel) ? `${p.sel} is not in this run. ` : p.sel != null ? "That portfolio is not in this run. " : "Nothing is selected. "}
        Pick a portfolio or an asset, in the figure or in a table below, to light it everywhere and read it here.
      </p>
      <Caveats notes={notesOf(d)} />
      <Method source={sourceLine(d)} lines={methodLines(d, p.frontier)} />
    </Rail>
  );
}

export function OptimizerRail(p: RailProps) {
  const c = p.sel != null ? p.cands.find((x) => x.id === p.sel) : undefined;
  if (c) return <CandidateReading c={c} p={p} />;
  if (p.sel != null && !isCandidateId(p.sel)) {
    const a = p.assets.find((x) => x.ticker === p.sel);
    if (a || p.opt?.universe.tickers.includes(p.sel)) return <AssetReading a={a} ticker={p.sel} p={p} />;
  }
  return <RunReading p={p} />;
}
