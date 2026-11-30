/**
 * Risk's reading. With a model selected: what it is, its VaR and ES in percent and dollars, where it sits among the
 * other models, and what the loaded backtest says of it. With a reference book selected: its atlas row and its place
 * in the machine. With nothing selected: the page in a few sentences. Every number is interpolated from the
 * responses the page already holds; a sentence whose value is missing is dropped.
 */
import type { ReactNode } from "react";
import { Caveats, Figures, Lineage, Method, Rail, RailHead, RailSection, Reading, nodeId } from "../../instrument";
import { KINDS, type Manifest } from "../../lib/artifacts";
import { fmtDate, fmtMultiple, fmtNum, fmtPct, fmtSci } from "../../lib/format";
import type { Envelope } from "../../lib/types";
import { backtestLabel, isConditional, modelInfo, modelLabel } from "../portfolio/info";
import { usd } from "../portfolio/shared";
import type { BacktestOut, RiskSummaryOut } from "../portfolio/types";
import type { AtlasBook } from "./atlas";
import { REJECT_BELOW, atlasRead, backtestOf, bookOf, bookStanding, conditionalGap, estimateOf, isInvalid, modelsAt, standing } from "./model";

const lvl = (a: number) => fmtNum(a * 100, 0);
const days = (h: number) => `${fmtNum(h, 0)} ${h === 1 ? "day" : "days"}`;
const notesOf = (e: Envelope | undefined): string[] => (!e?.notes ? [] : Array.isArray(e.notes) ? e.notes : [e.notes]);
const pval = (p: number) => (p < 0.001 ? fmtSci(p, 1) : fmtNum(p, 3));

function sourceLine(e: Envelope | undefined): ReactNode {
  const src = [...new Set((e?.provenance ?? []).map((p) => p.source).filter(Boolean))];
  const fetched = (e?.provenance ?? []).map((p) => p.fetched_at ?? "").sort().pop();
  if (!src.length) return undefined;
  return `source ${src.join(", ")}${fetched ? ` · fetched ${fetched.slice(0, 16).replace("T", " ")}Z` : ""}`;
}
const methodLines = (m: Record<string, unknown> | undefined): [string, ReactNode][] => Object.entries(m ?? {}).flatMap(([k, v]) => (typeof v === "string" || typeof v === "number" ? [[k, String(v)] as [string, ReactNode]] : []));

export interface AtlasState {
  manifest: Manifest | null;
  books: AtlasBook[];
  alpha: number;
  h: number;
  paths: number | null;
  loading: boolean;
  /** Why there is no atlas to read ("NOT YET RUN", "DATA UNAVAILABLE", …); null when there is one or it is loading. */
  absent: string | null;
}

export interface RiskRailProps {
  sel: string | null;
  /** The figure shows the portfolio's losses ("portfolio") or the atlas's books ("atlas"). */
  mode: "portfolio" | "atlas";
  /** No holdings are committed. */
  empty: boolean;
  summary: RiskSummaryOut | undefined;
  summaryLoading: boolean;
  summaryError: string | null;
  alpha: number;
  horizon: number;
  backtest: BacktestOut | undefined;
  atlas: AtlasState;
}

// ------------------------------------------------------------------- a model

function ModelReading({ model, d, alpha, horizon, backtest }: { model: string; d: RiskSummaryOut; alpha: number; horizon: number; backtest: BacktestOut | undefined }) {
  const e = estimateOf(d, alpha, model);
  const { valid } = modelsAt(d, alpha);
  const at = valid.find((m) => m.model === model);
  const st = standing(valid, model);
  const bt = backtestOf(backtest, model);
  const name = modelLabel(model);
  const others = d.alphas.filter((a) => Math.abs(a - alpha) > 1e-9).sort((a, b) => a - b);
  const cond = e ? isConditional(e) : null;
  const tailWeight = at && at.es != null && at.var > 0 ? at.es / at.var : null;

  return (
    <Rail>
      <RailHead id={`model · ${model} · VaR ${lvl(alpha)} · ${fmtNum(horizon, 0)}D`} title={name} />
      {at ? (
        <Figures
          items={[
            { label: `VaR ${lvl(alpha)}`, value: fmtPct(at.var, 2), tone: "neg" },
            { label: `ES ${lvl(alpha)}`, value: fmtPct(at.es, 2), tone: "neg" },
            { label: "VaR $", value: usd(at.varUsd) },
          ]}
        />
      ) : null}
      <Figures
        small
        items={[alpha, ...others].sort((a, b) => a - b).flatMap((a) => {
          const x = estimateOf(d, a, model);
          return [
            { label: `VaR ${lvl(a)}`, value: fmtPct(x?.var, 2), current: a === alpha },
            { label: `ES ${lvl(a)}`, value: fmtPct(x?.es, 2), current: a === alpha },
          ];
        })}
      />
      <Reading
        paras={[
          <>{modelInfo(model).text}</>,
          at ? (
            <>
              Over {days(horizon)} at {lvl(alpha)}% confidence, <b>{name}</b> puts the portfolio's VaR at <b>{fmtPct(at.var, 2)}</b>
              {at.varUsd != null && <> ({usd(at.varUsd)})</>}: a loss that size or worse is expected about {fmtPct(1 - alpha, 0)} of the time.
              {at.es != null && (
                <>
                  {" "}
                  When it happens, the average loss is its ES, <b>{fmtPct(at.es, 2)}</b>
                  {at.esUsd != null && <> ({usd(at.esUsd)})</>}
                  {tailWeight != null && <>, {fmtMultiple(tailWeight, 2)} its VaR</>}.
                </>
              )}
            </>
          ) : (
            <>
              {name} returned no usable VaR at {lvl(alpha)}% over {days(horizon)}
              {e?.error ? `: ${e.error}` : isInvalid(e) ? ": the estimate is outside the model's valid domain" : ""}. It has no rule in the figure.
            </>
          ),
          st && st.rank != null && st.n > 1 && (
            <>
              Of the {st.n} models that returned a value it ranks <b>{st.rank}</b> by size of loss, the most cautious first. {modelLabel(st.hi.model)} is the highest at {fmtPct(st.hi.var, 2)} and {modelLabel(st.lo.model)} the lowest at {fmtPct(st.lo.var, 2)}
              {st.spread != null && (
                <>
                  , a spread of <b>{fmtMultiple(st.spread, 2)}</b>
                </>
              )}
              .
            </>
          ),
          cond != null && (cond ? <>Its volatility follows the recent past, so its figure moves with the market's current state.</> : <>It weighs the whole sample alike, so its figure does not move with the market's current state.</>),
          horizon !== 1 && at && <>The bars in the figure are daily returns and this rule is a loss over {days(horizon)}, so it sits further out than a one-day figure would.</>,
          bt ? (
            <>
              Out of sample over {fmtNum(bt.card.T, 0)} days at {lvl(bt.alpha)}% confidence, losses went past its VaR on <b>{fmtNum(bt.card.exceptions, 0)}</b> days where {fmtNum(bt.card.expected, 1)} were promised ({fmtPct(bt.card.exception_rate, 2)} of days).
              {bt.rejected != null && bt.card.kupiec.p_value != null && (
                <>
                  {" "}
                  The Kupiec test {bt.rejected ? <b>rejects</b> : "does not reject"} that breach rate (p {pval(bt.card.kupiec.p_value)}).
                </>
              )}
              {bt.clustered != null && <> The breaches {bt.clustered ? "cluster in time" : "do not cluster in time"}.</>}
              {bt.card.traffic_light?.zone && <> Basel's traffic light puts it in the {bt.card.traffic_light.zone} zone.</>}
              {bt.rank != null && (
                <>
                  {" "}
                  By its joint VaR and ES score it ranks {bt.rank} of {bt.n}.
                </>
              )}
            </>
          ) : (
            <>The backtest below has not returned a result for this model, so nothing is said here about how it held out of sample.</>
          ),
        ]}
      />
      {bt && (
        <RailSection title={`Backtest · ${backtestLabel(model)}`}>
          <Figures
            small
            items={[
              { label: "Breaches", value: `${fmtNum(bt.card.exceptions, 0)} / ${fmtNum(bt.card.expected, 0)}`, tone: bt.rejected ? "neg" : undefined },
              { label: "Rate", value: fmtPct(bt.card.exception_rate, 2) },
              { label: "Kupiec p", value: bt.card.kupiec.p_value == null ? "—" : fmtNum(bt.card.kupiec.p_value, 3), tone: bt.rejected ? "neg" : undefined },
              { label: "Basel", value: bt.card.traffic_light?.zone?.toUpperCase() ?? "—", tone: bt.card.traffic_light?.zone === "red" ? "neg" : undefined },
            ]}
          />
        </RailSection>
      )}
      <Caveats notes={[...(e?.notes ?? []), ...notesOf(d)]} />
      <Method source={sourceLine(d)} lines={[...(e?.reference ? [["reference", e.reference] as [string, ReactNode]] : []), ...methodLines(d.method)]} />
    </Rail>
  );
}

// ------------------------------------------------------------------- a reference book

function atlasMethod(a: AtlasState): [string, ReactNode][] {
  const m = a.manifest;
  if (!m) return [];
  return [
    ["artifact", `${m.kind}/${m.id}`],
    ...(m.engine ? [["engine", m.engine] as [string, ReactNode]] : []),
    ...(a.paths != null ? [["paths", fmtNum(a.paths, 0)] as [string, ReactNode]] : []),
    ...(m.survivorship ? [["survivorship", m.survivorship] as [string, ReactNode]] : []),
  ];
}

function BookReading({ book, atlas }: { book: string; atlas: AtlasState }) {
  const st = bookStanding(atlas.books, book);
  if (!st) return null;
  const b = st.book;
  const m = atlas.manifest;
  return (
    <Rail>
      <RailHead id={`product · ${nodeId.product(KINDS.atlas)} · book · VaR ${lvl(atlas.alpha)} · ${fmtNum(atlas.h, 0)}D`} title={b.book.toUpperCase()} />
      <Figures
        items={[
          { label: "FHS VaR", value: fmtPct(b.fhs?.var, 2), tone: b.fhs ? "neg" : undefined },
          { label: "t-cop VaR", value: fmtPct(b.tcop?.var, 2), tone: b.tcop ? "neg" : undefined },
          { label: "Δ VaR", value: fmtPct(b.gap, 2, { signed: true }) },
        ]}
      />
      <Figures
        small
        items={[
          { label: "FHS ES", value: fmtPct(b.fhs?.es, 2) },
          { label: "t-cop ES", value: fmtPct(b.tcop?.es, 2) },
        ]}
      />
      <Reading
        paras={[
          <>
            <b>{b.book.toUpperCase()}</b> is one of the {atlas.books.length} reference books the nightly Monte Carlo atlas runs{m?.data_asof ? <>, on data to {fmtDate(m.data_asof)}</> : null}.
          </>,
          b.fhs && (
            <>
              Over {days(atlas.h)} at {lvl(atlas.alpha)}% confidence, filtered historical simulation puts its VaR at <b>{fmtPct(b.fhs.var, 2)}</b> of the book and its ES at {fmtPct(b.fhs.es, 2)}.
            </>
          ),
          b.tcop && (
            <>
              The Student-t copula puts its VaR at <b>{fmtPct(b.tcop.var, 2)}</b> and its ES at {fmtPct(b.tcop.es, 2)}
              {b.gap != null && (
                <>
                  : {fmtPct(Math.abs(b.gap), 2)} {b.gap > 0 ? "more" : b.gap < 0 ? "less" : "apart from"} than the simulation's VaR
                </>
              )}
              .
            </>
          ),
          (!b.fhs || !b.tcop) && <>Only one of the two methods ran for it at this level, so it has no point in the atlas figure.</>,
          st.rank != null && st.n > 1 && (
            <>
              By simulated VaR it ranks <b>{st.rank}</b> of {st.n} books, the largest loss first.
            </>
          ),
          atlas.paths != null && <>Each figure comes from {fmtNum(atlas.paths, 0)} simulated paths.</>,
        ]}
      />
      <Lineage id={nodeId.product(KINDS.atlas)} what="the Monte Carlo atlas" />
      <Caveats notes={m?.notes} />
      <Method source={sourceLine(m ?? undefined)} lines={atlasMethod(atlas)} />
    </Rail>
  );
}

// ------------------------------------------------------------------- nothing selected

function PageReading({ p, stray }: { p: RiskRailProps; stray: string | null }) {
  const { summary: d, alpha, horizon, atlas } = p;
  const portfolio = p.mode === "portfolio";
  const { valid, invalid } = modelsAt(d, alpha);
  const st = standing(valid);
  const gap = conditionalGap(valid, isConditional);
  const ar = atlasRead(atlas.books);
  const m = atlas.manifest;
  const s = d?.stats;
  const meta = d?.portfolio;

  const atlasParas: ReactNode[] = [
    atlas.loading && <>The nightly atlas is loading.</>,
    atlas.absent && <>The nightly Monte Carlo atlas cannot be read: {atlas.absent.toLowerCase()}.</>,
    !atlas.loading && !atlas.absent && m && ar.n === 0 && (
      <>
        The atlas has no run at {lvl(atlas.alpha)}% over {days(atlas.h)}.
      </>
    ),
    ar.n > 0 && (
      <>
        {portfolio ? "Below, the" : "The"} nightly atlas simulates <b>{ar.n}</b> reference {ar.n === 1 ? "book" : "books"} at {lvl(atlas.alpha)}% over {days(atlas.h)}
        {m?.data_asof ? <>, on data to {fmtDate(m.data_asof)}</> : null}
        {atlas.paths != null ? <>, {fmtNum(atlas.paths, 0)} paths each</> : null}.
        {ar.hi?.fhs && ar.lo?.fhs && ar.hi !== ar.lo && (
          <>
            {" "}
            {ar.hi.book.toUpperCase()} carries the largest simulated VaR at {fmtPct(ar.hi.fhs.var, 2)} and {ar.lo.book.toUpperCase()} the smallest at {fmtPct(ar.lo.fhs.var, 2)}.
          </>
        )}
        {ar.both > 0 && (
          <>
            {" "}
            The Student-t copula gives the larger VaR for {ar.copulaHigher} of the {ar.both} {ar.both === 1 ? "book" : "books"} both methods ran for.
          </>
        )}
      </>
    ),
  ];

  return (
    <Rail>
      <RailHead
        id={portfolio ? `page · risk · VaR ${lvl(alpha)} · ${fmtNum(horizon, 0)}D` : `page · risk · ${nodeId.product(KINDS.atlas)} · VaR ${lvl(atlas.alpha)} · ${fmtNum(atlas.h, 0)}D`}
        title={portfolio ? "The portfolio's losses" : "The reference books' losses"}
      />
      <Reading
        paras={[
          stray && <>The selection in the link, {stray}, is not among what is loaded now, so nothing is lit.</>,
          p.empty && <>No portfolio is committed, so the figure shows the nightly atlas instead: each reference book at its simulated VaR against its Student-t copula VaR.</>,
          !p.empty && p.summaryError && <>The portfolio's risk summary is unavailable ({p.summaryError}), so the figure shows the nightly atlas instead.</>,
          portfolio && !d && p.summaryLoading && <>The portfolio's risk is being computed.</>,
          portfolio && d && meta && (
            <>
              The committed portfolio holds <b>{fmtNum(meta.holdings.length, 0)}</b> {meta.holdings.length === 1 ? "name" : "names"} on {usd(meta.notional)}, measured over {fmtNum(meta.observations, 0)} daily returns from {fmtDate(meta.start)} to {fmtDate(meta.end)}. The figure is those returns as a histogram, with each model's VaR as a rule on the loss side.
            </>
          ),
          portfolio && st && st.n > 1 && (
            <>
              Over {days(horizon)} at {lvl(alpha)}% confidence the {st.n} models put VaR between <b>{fmtPct(st.lo.var, 2)}</b> ({modelLabel(st.lo.model)}) and <b>{fmtPct(st.hi.var, 2)}</b> ({modelLabel(st.hi.model)})
              {st.hi.varUsd != null && st.lo.varUsd != null && (
                <>
                  , or {usd(st.lo.varUsd)} to {usd(st.hi.varUsd)}
                </>
              )}
              {st.spread != null && <>: a spread of {fmtMultiple(st.spread, 2)}</>}.
              {gap != null && (
                <>
                  {" "}
                  The models that follow recent volatility average {fmtPct(Math.abs(gap), 0)} {gap >= 0 ? "above" : "below"} the ones that do not.
                </>
              )}
            </>
          ),
          portfolio && d && invalid.length > 0 && (
            <>
              {invalid.map(modelLabel).join(", ")} returned no usable estimate at this level and {invalid.length === 1 ? "has" : "have"} no rule.
            </>
          ),
          portfolio && s && (
            <>
              The returns ran at {fmtPct(s.vol_annualized, 1)} annualised volatility; the worst day lost {fmtPct(Math.abs(s.min), 2)} and the deepest drawdown was {fmtPct(Math.abs(s.max_drawdown), 1)}. Their skew is {fmtNum(s.skew, 2)} and excess kurtosis {fmtNum(s.excess_kurtosis, 1)}
              {s.jarque_bera?.p_value != null && s.jarque_bera.p_value < REJECT_BELOW ? ", and the Jarque–Bera test rejects a normal shape" : ""}.
            </>
          ),
          ...atlasParas,
        ]}
      />
      <p className="in-dim">
        Nothing is selected. {portfolio ? "Pick a model's rule in the figure, or its row in the models table, the bars or the scorecard below, to light it everywhere and read it here. A book in the atlas table can be picked too." : "Pick a book, in the figure or in the atlas table below, to light it and read it here."}
      </p>
      {!portfolio && m && <Lineage id={nodeId.product(KINDS.atlas)} what="the Monte Carlo atlas" />}
      <Caveats notes={portfolio ? notesOf(d) : m?.notes} />
      {portfolio ? <Method source={sourceLine(d)} lines={methodLines(d?.method)} /> : <Method source={sourceLine(m ?? undefined)} lines={atlasMethod(atlas)} />}
    </Rail>
  );
}

export function RiskRail(p: RiskRailProps) {
  const book = bookOf(p.sel);
  if (book != null && p.atlas.books.some((b) => b.book === book)) return <BookReading book={book} atlas={p.atlas} />;
  if (p.sel != null && book == null && p.summary && p.summary.estimates.some((e) => e.model === p.sel)) return <ModelReading model={p.sel} d={p.summary} alpha={p.alpha} horizon={p.horizon} backtest={p.backtest} />;
  return <PageReading p={p} stray={p.sel} />;
}
