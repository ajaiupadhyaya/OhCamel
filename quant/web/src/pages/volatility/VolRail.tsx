/**
 * Volatility's reading: with an expiry selected, how far out it is, what it prices at the money, its skew, where
 * it sits in the term structure and how many contracts stand behind it; with a cone horizon selected, where
 * today's realized vol sits in its own history; with nothing selected, the page in a few sentences. Every number
 * is interpolated from the responses the page already holds; a sentence whose value is missing is dropped.
 */
import type { ReactNode } from "react";
import { Caveats, Chips, Figures, Lineage, Method, Rail, RailHead, RailSection, Reading, lineageOf, machineHref, nodeId, useMachineGraph, type Chip } from "../../instrument";
import { ApiError, isDataUnavailable } from "../../lib/api";
import { fmtDate, fmtNum, fmtPct } from "../../lib/format";
import type { ProvenanceRecord } from "../../lib/types";
import { ESTIMATOR_LABEL } from "./info";
import { coneRow, contractCounts, expiryRead, horizonOf, notesOf, realizedNow, termShape, type ExpiryRead } from "./model";
import { fmtDays } from "./shared";
import type { ConeRow, Realized, Surface } from "./types";

const pts = (v: number, d = 1) => fmtNum(Math.abs(v) * 100, d);
const vol = (v: number | null | undefined) => fmtPct(v, 1);
const fin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

function sourceLine(prov: ProvenanceRecord[] | undefined): ReactNode {
  const src = [...new Set((prov ?? []).map((p) => p.source).filter(Boolean))];
  const fetched = (prov ?? []).map((p) => p.fetched_at ?? "").sort().pop();
  if (!src.length) return undefined;
  return `source ${src.join(", ")}${fetched ? ` · fetched ${fetched.slice(0, 16).replace("T", " ")}Z` : ""}`;
}
const methodLines = (m: Record<string, unknown> | undefined): [string, ReactNode][] => Object.entries(m ?? {}).filter((e): e is [string, string] => typeof e[1] === "string");

/** The surface products and the option chain, where the machine's graph carries them. */
const ALSO = (t: string) => [`o:${t}`, nodeId.product("vol.surface"), nodeId.product("vol.surface_league"), nodeId.product("vol.surface_history"), nodeId.product("vol.forecast_league")];

function useNodes(ticker: string) {
  const g = useMachineGraph().data;
  const has = (id: string) => !!g && lineageOf(g, id) != null;
  const also: Chip[] = g
    ? ALSO(ticker).flatMap((id) => {
        const n = lineageOf(g, id)?.node;
        return n ? [{ key: id, label: n.n || n.l, to: machineHref(id), title: `${n.k} · ${id}` }] : [];
      })
    : [];
  return { has, also };
}

function InMachine({ ticker, first }: { ticker: string; first: "chain" | "series" }) {
  const { has, also } = useNodes(ticker);
  const chain = `o:${ticker}`;
  const series = nodeId.ticker(ticker);
  const id = first === "chain" && has(chain) ? chain : has(series) ? series : has(chain) ? chain : null;
  const rest = also.filter((c) => c.key !== id);
  return (
    <>
      {id && <Lineage id={id} what={ticker} />}
      {rest.length > 0 && (
        <RailSection title={id ? "Also in the machine" : "In the machine"}>
          <Chips label="Also in the machine" items={rest} />
        </RailSection>
      )}
    </>
  );
}

// ------------------------------------------------------------------ an expiry
function ExpiryReading({ e, s, goTo }: { e: ExpiryRead; s: Surface; goTo: (tab: "surface" | "chain" | "density") => void }) {
  const { row: r, summary: sm, smile } = e;
  const rr = r.rr_25d;
  const fit = smile?.fit;
  const fails = fit?.butterfly.arbitrage_free === false;
  const caveats = [...(e.error ? [e.error] : []), ...notesOf(s).filter((n) => n.includes(e.slice))];
  return (
    <Rail>
      <RailHead id={`expiry · ${e.slice} · ${s.underlying} options`} title={`${s.underlying}, ${fmtDate(r.expiry)} expiry`} />
      <Figures
        items={[
          { label: "To expiry", value: fmtDays(r.dte) },
          { label: "ATM vol", value: vol(r.atm_iv) },
          { label: "25Δ skew · pts", value: fin(rr) ? fmtNum(rr * 100, 1, { signed: true }) : "—" },
        ]}
      />
      <Figures
        small
        items={[
          { label: "Forward", value: fmtNum(r.forward, 2) },
          { label: "Move", value: fin(r.implied_move) ? `±${fmtPct(r.implied_move, 1)}` : "—" },
          { label: "Listed", value: fmtNum(sm?.n_contracts, 0) },
          { label: "In fit", value: fmtNum(r.n_smile, 0) },
          { label: "Butterfly", value: fit ? (fails ? "FAIL" : "PASS") : "—", tone: fails ? "neg" : undefined },
        ]}
      />
      <Reading
        paras={[
          <>
            This expiry is <b>{fmtDays(r.dte)}</b> out, on {fmtDate(r.expiry)}.{" "}
            {fin(r.atm_iv) ? (
              <>
                Options there price at-the-money volatility of <b>{vol(r.atm_iv)}</b> a year.
              </>
            ) : (
              <>No at-the-money volatility could be fitted for it.</>
            )}
          </>,
          fin(rr) && fin(r.iv_put_25d) && fin(r.iv_call_25d) ? (
            <>
              The 25-delta put prices {vol(r.iv_put_25d)} and the 25-delta call {vol(r.iv_call_25d)}: the put is <b>{pts(rr)} vol points</b> {rr < 0 ? "dearer" : "cheaper"}, so protection against a fall costs {rr < 0 ? "more" : "less"} than the same reach upward.
            </>
          ) : (
            fin(r.skew_slope) && (
              <>
                At the money the fitted smile slopes {r.skew_slope < 0 ? "down" : "up"} as strikes rise, by {fmtNum(r.skew_slope, 3)} per unit of log-strike.
              </>
            )
          ),
          e.rank != null && e.ranked > 1 && (
            <>
              Its at-the-money vol ranks <b>{e.rank}</b> of {e.ranked} expiries, highest first.
              {e.nearer && fin(e.nearer.atm_iv) && <> The expiry before it ({fmtDays(e.nearer.dte)}) prices {vol(e.nearer.atm_iv)}.</>}
              {e.farther && fin(e.farther.atm_iv) && <> The one after ({fmtDays(e.farther.dte)}) prices {vol(e.farther.atm_iv)}.</>}
            </>
          ),
          sm && (
            <>
              <b>{fmtNum(sm.n_contracts, 0)}</b> contracts are listed for it. {fmtNum(sm.n_valid, 0)} carry a usable two-sided quote and {fmtNum(r.n_smile, 0)} went into the fit
              {fit ? <>, which misses those quotes by {fmtNum(fit.rmse_vol_pts, 2)} vol points (root mean square)</> : null}.
            </>
          ),
          fin(r.implied_move) && fin(r.straddle) && (
            <>
              The at-the-money straddle costs {fmtNum(r.straddle, 2)}, which prices a move of about ±{fmtPct(r.implied_move, 1)} by expiry.
            </>
          ),
          fails && <>The fitted smile fails the butterfly check, so as fitted it admits a static arbitrage across strikes.</>,
        ]}
      />
      <RailSection title="This expiry in the ledger">
        <Chips
          label="This expiry in the ledger"
          items={[
            { key: "surface", label: "Smile and term →", onClick: () => goTo("surface") },
            { key: "chain", label: "Chain →", onClick: () => goTo("chain") },
            { key: "density", label: "Density →", onClick: () => goTo("density") },
          ]}
        />
      </RailSection>
      <InMachine ticker={s.underlying} first="chain" />
      <Caveats notes={caveats} />
      <Method source={sourceLine(s.provenance)} lines={methodLines(s.method)} />
    </Rail>
  );
}

// ------------------------------------------------------------------ a cone horizon
function HorizonReading({ c, r }: { c: ConeRow; r: Realized }) {
  const est = ESTIMATOR_LABEL[r.estimator] ?? r.estimator;
  return (
    <Rail>
      <RailHead id={`horizon · ${c.horizon} sessions · ${nodeId.ticker(r.ticker)}`} title={`${r.ticker}, realized over ${c.horizon} sessions`} />
      <Figures
        items={[
          { label: "Today", value: vol(c.current) },
          { label: "Percentile", value: fmtNum(c.current_pctile * 100, 0) },
          { label: "Median", value: vol(c.p50) },
        ]}
      />
      <Figures
        small
        items={[
          { label: "Min", value: vol(c.min) },
          { label: "P10", value: vol(c.p10) },
          { label: "P25", value: vol(c.p25) },
          { label: "P75", value: vol(c.p75) },
          { label: "P90", value: vol(c.p90) },
          { label: "Max", value: vol(c.max) },
        ]}
      />
      <Reading
        paras={[
          <>
            Over the last <b>{c.horizon}</b> sessions to {fmtDate(r.as_of)}, {r.ticker} realized <b>{vol(c.current)}</b> a year by the {est} estimator.
          </>,
          <>
            That sits at percentile <b>{fmtNum(c.current_pctile * 100, 0)}</b> of {fmtNum(c.n_windows, 0)} windows of the same length in the history shown. The median window realized {vol(c.p50)}; the calmest {vol(c.min)} and the wildest {vol(c.max)}.
          </>,
          <>
            Half of those windows fell between {vol(c.p25)} and {vol(c.p75)}, and today is {c.current > c.p75 ? "above" : c.current < c.p25 ? "below" : "inside"} that band.
          </>,
        ]}
      />
      <InMachine ticker={r.ticker} first="series" />
      <Caveats notes={notesOf(r)} />
      <Method source={sourceLine(r.provenance)} lines={methodLines(r.method)} />
    </Rail>
  );
}

// ------------------------------------------------------------------ the page
export interface ChainState {
  loading: boolean;
  error: unknown;
}

function chainReason(error: unknown): string {
  if (isDataUnavailable(error)) return "the server is running on its offline dataset";
  if (error instanceof ApiError && error.status === 404) return "no options are listed for it";
  if (error instanceof ApiError && error.detail) return String(error.detail);
  return error instanceof Error ? error.message : "the chain could not be read";
}

function PageReading({ ticker, sel, s, r, chain, realizedState }: { ticker: string; sel: string | null; s: Surface | undefined; r: Realized | undefined; chain: ChainState; realizedState: ChainState }) {
  const counts = contractCounts(s?.expiries);
  const shape = termShape(s?.term_structure);
  const rv = realizedNow(r);
  const atm = s?.atm_30d?.iv;
  const v = s?.svi_violations;
  const cone = coneRow(r, r?.window ?? null);
  const vrp = r?.vrp;
  const byTime = s ? [...s.term_structure].sort((a, b) => a.dte - b.dte) : [];
  const loading = chain.loading || (!s && !r && realizedState.loading);
  return (
    <Rail>
      <RailHead id={`page · volatility · ${nodeId.ticker(ticker)}`} title={s ? `${ticker}, what its options price` : `${ticker}, what it has delivered`} />
      {(s || rv) && (
        <Figures
          items={[
            { label: "Spot", value: s ? fmtNum(s.spot, 2) : "—" },
            { label: "ATM · 1M", value: vol(atm) },
            { label: rv ? `Realized · ${rv.window}D` : "Realized", value: vol(rv?.vol) },
          ]}
        />
      )}
      <Reading
        paras={[
          loading && <>Reading {ticker}'s option chain and price history…</>,
          s && (
            <>
              <b>{ticker}</b> trades at <b>{fmtNum(s.spot, 2)}</b> as of {fmtDate(s.as_of)}. <b>{counts.expiries}</b> expiries are listed
              {byTime.length > 1 && (
                <>
                  , from {fmtDays(byTime[0].dte)} to {fmtDays(byTime[byTime.length - 1].dte)} out
                </>
              )}
              , with {fmtNum(counts.listed, 0)} contracts between them; {fmtNum(counts.valid, 0)} carry a usable two-sided quote.
            </>
          ),
          shape && (
            <>
              At-the-money volatility is {vol(shape.first.atm_iv)} at the nearest expiry ({fmtDays(shape.first.dte)}) and {vol(shape.last.atm_iv)} at the farthest ({fmtDays(shape.last.dte)}): the term structure is <b>{shape.dir}</b>
              {shape.dir === "falling" ? ", so near-dated options price more volatility than far-dated ones" : shape.dir === "rising" ? ", so far-dated options price more volatility than near-dated ones" : ""}.
            </>
          ),
          s && fin(atm) && rv && (
            <>
              One month out, options price {vol(atm)} a year. Over the last {rv.window} sessions the underlying realized {vol(rv.vol)}, so they price <b>{pts(atm - rv.vol)} vol points</b> {atm >= rv.vol ? "more" : "less"} than it delivered.
            </>
          ),
          s && v && (
            <>
              {v.n_slices - v.butterfly_violations} of {v.n_slices} fitted smiles pass the butterfly check, and {v.calendar_pairs_quoted - v.calendar_violations_quoted} of {v.calendar_pairs_quoted} neighbouring pairs pass the calendar check where both are quoted.
            </>
          ),
          !s && !chain.loading && chain.error != null && (
            <>
              The live option chain for {ticker} is not available: {chainReason(chain.error)}. The figure shows the realized cone instead; the Surface, Density and Chain tabs list what they compute once a chain can be read.
            </>
          ),
          !s && r && rv && (
            <>
              Over the last <b>{rv.window}</b> sessions to {fmtDate(r.as_of)}, {ticker} realized <b>{vol(rv.vol)}</b> a year by the {ESTIMATOR_LABEL[rv.estimator] ?? rv.estimator} estimator.
            </>
          ),
          !s && cone && (
            <>
              At the {cone.horizon}-session horizon today's reading sits at percentile <b>{fmtNum(cone.current_pctile * 100, 0)}</b> of {fmtNum(cone.n_windows, 0)} windows; the median window realized {vol(cone.p50)}.
            </>
          ),
          !s && vrp && (
            <>
              The {vrp.implied_source.split(" (")[0]} puts implied volatility at {vol(vrp.implied)}, {pts(vrp.vol_premium)} vol points {vrp.vol_premium >= 0 ? "above" : "below"} what was realized.
            </>
          ),
          !s && !r && !loading && realizedState.error != null && <>The price history for {ticker} could not be read either, so there is nothing to draw.</>,
        ]}
      />
      {!loading && sel != null && <p className="in-dim">The selection ({sel}) is not in what is loaded for {ticker}, so the page is read instead. Press Esc to clear it.</p>}
      {!loading && sel == null && (
        <p className="in-dim">
          Nothing is selected.{" "}
          {s ? "Pick an expiry, its line in the figure or its row in the arbitrage and carry tables below, to light it everywhere and read it here. A horizon in the cone table can be picked too." : "Pick a horizon, its rule in the figure or its row in the cone table below, to read where today sits in its history."}
        </p>
      )}
      <InMachine ticker={ticker} first="series" />
      <Caveats notes={[...notesOf(s), ...notesOf(r)]} />
      <Method source={sourceLine(s?.provenance ?? r?.provenance)} lines={methodLines(s ? s.method : r?.method)} />
    </Rail>
  );
}

export function VolRail({ ticker, sel, surface, realized, chain, realizedState, goTo }: { ticker: string; sel: string | null; surface: Surface | undefined; realized: Realized | undefined; chain: ChainState; realizedState: ChainState; goTo: (tab: "surface" | "chain" | "density") => void }) {
  const e = expiryRead(surface, sel);
  if (e && surface) return <ExpiryReading e={e} s={surface} goTo={goTo} />;
  const c = coneRow(realized, horizonOf(sel));
  if (c && realized) return <HorizonReading c={c} r={realized} />;
  return <PageReading ticker={ticker} sel={sel} s={surface} r={realized} chain={chain} realizedState={realizedState} />;
}
