/**
 * Company's reading: with a measure selected, what it is, what it did over the periods shown, where its latest
 * value stands in that window and what the accounting screens say that bears on it; with nothing selected, the
 * company in a few sentences. Every number is interpolated from the profile, ratios, scores and (when the DCF tab
 * has already computed one) valuation responses; a sentence whose value is missing is dropped.
 */
import { useCallback, useSyncExternalStore, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Caveats, Figures, Lineage, Method, RailHead, RailSection, RangeBar, Rail, Reading, lineageOf, machineHref, nodeId, selClass, useMachineGraph } from "../../instrument";
import { ApiError } from "../../lib/api";
import { fmtDate, fmtNum, fmtPct, fmtSignedPct } from "../../lib/format";
import type { Envelope } from "../../lib/types";
import { currentDcf, direction, longestCagr, standing, type Basis, type DcfEntry, type ScoreFacts, type Track } from "./model";
import { money, periodLabel } from "./shared";
import type { DcfOut, Profile, Ratios } from "./types";

const neg = (v: number | null | undefined) => (v != null && v < 0 ? ("neg" as const) : undefined);
const notesOf = (e: Envelope | undefined): string[] => (!e?.notes ? [] : Array.isArray(e.notes) ? e.notes : [e.notes]);
/** A change between two fractions, in percentage points. */
const points = (d: number) => `${fmtNum(Math.abs(d) * 100, 1)} ${Math.abs(d) * 100 === 1 ? "point" : "points"}`;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const passed = (v: 0 | 1 | null, yes: string, no: string): string | null => (v == null ? null : v ? yes : no);

function sourceLine(e: Envelope | undefined): ReactNode {
  const prov = e?.provenance ?? [];
  const src = [...new Set(prov.map((p) => p.source).filter(Boolean))];
  if (!src.length) return undefined;
  const fetched = prov.map((p) => p.fetched_at ?? "").sort().pop();
  return `source ${src.join(", ")}${fetched ? ` · fetched ${fetched.slice(0, 16).replace("T", " ")}Z` : ""}`;
}
const fetchedOn = (e: Envelope | undefined): string | undefined => (e?.provenance ?? []).map((p) => p.fetched_at ?? "").filter(Boolean).sort().pop();
const sourcesOf = (e: Envelope | undefined): string[] => [...new Set((e?.provenance ?? []).map((p) => p.source).filter(Boolean))];

/**
 * The valuation the DCF tab is showing, read from the query cache without asking for one: the page says what the
 * tab's inputs imply only when the tab has already computed it.
 */
export function useCurrentDcf(ticker: string): { data: DcfOut; overridden: boolean } | null {
  const cache = useQueryClient().getQueryCache();
  const path = `/fundamentals/${encodeURIComponent(ticker)}/dcf`;
  const subscribe = useCallback((cb: () => void) => cache.subscribe(cb), [cache]);
  // The snapshot is the result object itself (stable while the cache holds it), with whether it carries overrides.
  const read = useCallback(() => {
    const entries: DcfEntry[] = cache.findAll({ queryKey: ["POST", path] }).map((q) => ({ body: q.queryKey[2], active: q.getObserversCount() > 0, data: q.state.data as DcfOut | undefined }));
    return currentDcf(entries);
  }, [cache, path]);
  const data = useSyncExternalStore(subscribe, () => read()?.data ?? null, () => null);
  const overridden = useSyncExternalStore(subscribe, () => read()?.overridden ?? false, () => false);
  return data ? { data, overridden } : null;
}

/** The measures as buttons: the scope's legend, and the same in the reading. */
export function MeasureKeys({ tracks, sel, pick }: { tracks: Track[]; sel: string | null; pick: (key: string) => void }) {
  return (
    <span className="co-keys" role="group" aria-label="Measures">
      {tracks.map((t) => (
        <button key={t.key} type="button" data-sel className={`co-key ${selClass(sel, t.key)}`} aria-pressed={sel === t.key} title={cap(t.name)} onClick={() => pick(t.key)}>
          {t.label}
        </button>
      ))}
    </span>
  );
}

/** The warehouse's filings track for the ticker (`s:<TICKER>`), when the machine keeps one. */
function FilingsTrack({ ticker }: { ticker: string }) {
  const graph = useMachineGraph();
  if (!graph.data) return null;
  const id = `s:${ticker}`;
  const lin = lineageOf(graph.data, id);
  if (!lin)
    return (
      <RailSection title="Filings track">
        <p className="in-dim">The machine's graph has no filings track ({id}) for {ticker}.</p>
      </RailSection>
    );
  const names = (ns: typeof lin.reads) => ns.map((n) => n.n || n.l).join(", ");
  return (
    <RailSection title="Filings track">
      <p>
        The warehouse keeps a filings track for it, {lin.node.n || lin.node.l}.{lin.reads.length > 0 && <> It is written by {names(lin.reads)}.</>}
        {lin.feeds.length > 0 ? <> It is read by {names(lin.feeds)}.</> : <> Nothing in the machine reads it directly.</>}
        {lin.node.status === "missing" && lin.node.why && <> {lin.node.why}</>}
      </p>
      <p className="in-open">
        <Link to={machineHref(id)}>Open the filings track on the machine →</Link>
      </p>
    </RailSection>
  );
}

export interface CompanyRailProps {
  ticker: string;
  profile: Profile | undefined;
  ratios: Ratios | undefined;
  scores: ScoreFacts | null;
  basis: Basis;
  tracks: Track[];
  selected: Track | undefined;
  /** The tab the ledger is showing. */
  tab: string;
  loading: boolean;
  error: unknown;
  pick: (key: string) => void;
}

/** What the accounting screens say that bears on one measure: each sentence needs its value or is dropped. */
function scoreParas(key: string, s: ScoreFacts | null): ReactNode[] {
  if (!s) return [];
  const f = s.f != null && s.fOf > 0 && (
    <>
      It passes <b>{fmtNum(s.f, 0)}</b> of Piotroski's {fmtNum(s.fOf, 0)} accounting tests.
    </>
  );
  const m = s.m != null && s.mThreshold != null && s.mFlag != null && (
    <>
      Beneish's M-score is {fmtNum(s.m, 2)}, {s.mFlag ? "on the manipulator-like side of" : "clear of"} its threshold of {fmtNum(s.mThreshold, 2)}.
    </>
  );
  const sloan = s.sloan != null && (
    <>
      Sloan's accruals ratio is <b>{fmtSignedPct(s.sloan, 1)}</b> of average assets: {s.sloan > 0 ? "earnings ran ahead of operating cash by that much" : "operating cash covered the reported earnings"}
      {s.sloanWords ? ` (${s.sloanWords})` : ""}.
    </>
  );
  const accrual = passed(s.test("F_ACCRUAL"), "Cash from operations exceeded net income, which Piotroski counts as a pass.", "Cash from operations did not exceed net income, which Piotroski counts as a fail.");
  switch (key) {
    case "gross_margin": {
      const t = passed(s.test("F_dMARGIN"), "Piotroski's gross-margin test passes: the margin is higher than a year earlier.", "Piotroski's gross-margin test fails: the margin is not higher than a year earlier.");
      const gmi = s.index("GMI");
      return [t, gmi != null && <>Beneish's gross margin index, the prior year's margin over this year's, is {fmtNum(gmi, 2)}.</>, m];
    }
    case "revenue_growth": {
      const sgi = s.index("SGI");
      return [sgi != null && <>Beneish's sales growth index, this year's sales over last year's, is {fmtNum(sgi, 2)}; fast growth raises the M-score.</>, m, f];
    }
    case "operating_margin":
      return [
        s.z2 != null && (
          <>
            Altman's Z″ reads <b>{fmtNum(s.z2, 2)}</b>
            {s.z2Zone ? `, in its ${s.z2Zone} zone` : ""}.
            {s.z2Ebit?.contribution != null && <> Operating profit over assets enters it with a coefficient of {fmtNum(s.z2Ebit.coefficient, 2)} and contributes {fmtNum(s.z2Ebit.contribution, 2)}.</>}
          </>
        ),
        f,
      ];
    case "net_margin":
    case "fcf_margin":
      return [accrual, sloan];
    case "roic": {
      const roa = passed(s.test("F_ROA"), "return on assets is positive", "return on assets is not positive");
      const d = passed(s.test("F_dROA"), "it rose from the prior year", "it did not rise from the prior year");
      return [(roa || d) && <>On Piotroski's return tests, {[roa, d].filter(Boolean).join(" and ")}.</>, f];
    }
    default:
      return [f];
  }
}

function MeasureReading({ p, t }: { p: CompanyRailProps; t: Track }) {
  const [params] = useSearchParams();
  const lab = (iso: string) => periodLabel(iso, p.basis);
  const st = standing(t);
  const dir = direction(t.change);
  const tone = t.lossBelowZero ? neg(t.latest.v) : undefined;
  const signed = t.key === "revenue_growth";
  const val = (v: number) => (signed ? fmtSignedPct(v, 1) : fmtPct(v, 1));
  const toRatios = new URLSearchParams(params);
  toRatios.set("tab", "ratios");
  const name = p.profile?.name ?? p.ticker;
  return (
    <Rail>
      <RailHead id={`ratio · ${t.key} · ${p.basis === "ttm" ? "rolling twelve months" : "fiscal years"}`} title={`${name}: ${t.name}`} />
      <Figures
        items={[
          { label: `Latest ${lab(t.latest.period)}`, value: val(t.latest.v), tone },
          { label: `Since ${lab(t.first.period)}`, value: t.change == null ? fmtNum(null) : `${t.change > 0 ? "+" : t.change < 0 ? "−" : ""}${fmtNum(Math.abs(t.change) * 100, 1)} pt` },
          { label: "Periods", value: fmtNum(t.pts.length, 0) },
        ]}
      />
      {t.high.v > t.low.v && (
        <RailSection title={`Range, ${lab(t.first.period)} to ${lab(t.latest.period)}`}>
          <RangeBar lo={t.low.v} hi={t.high.v} value={t.latest.v} loLabel={val(t.low.v)} hiLabel={val(t.high.v)} />
        </RailSection>
      )}
      <Reading
        paras={[
          <>
            {cap(t.name)} was <b>{val(t.latest.v)}</b> in {lab(t.latest.period)}
            {dir && t.change != null && dir !== "held" && (
              <>
                , {dir === "rose" ? "up" : "down"} <b>{points(t.change)}</b> from {val(t.first.v)} in {lab(t.first.period)}
              </>
            )}
            {dir === "held" && <>, the same as in {lab(t.first.period)}</>}.{t.lossBelowZero && t.latest.v < 0 && <> Below zero, it is a loss.</>}
          </>,
          t.pts.length > 1 && t.high.v > t.low.v && (
            <>
              Across the {fmtNum(t.pts.length, 0)} periods shown its high was {val(t.high.v)} in {lab(t.high.period)} and its low {val(t.low.v)} in {lab(t.low.period)}. {fmtNum(st.above, 0)} of the other {fmtNum(st.of - 1, 0)} {st.of - 1 === 1 ? "period was" : "periods were"} higher than the latest.
            </>
          ),
          ...scoreParas(t.key, p.scores),
        ]}
      />
      {p.tab !== "ratios" && (
        <p className="in-open">
          <Link to={{ search: `?${toRatios.toString()}` }}>Open its row on the Ratios tab →</Link>
        </p>
      )}
      <Lineage id={nodeId.ticker(p.ticker)} what={p.ticker} />
      <FilingsTrack ticker={p.ticker} />
      <Caveats notes={notesOf(p.ratios)} />
      <Method source={sourceLine(p.ratios)} lines={Object.entries(p.ratios?.method ?? {})} />
    </Rail>
  );
}

function PageReading({ p }: { p: CompanyRailProps }) {
  const { profile: pr, ratios: ra, tracks: ts } = p;
  const dcf = useCurrentDcf(p.ticker);
  const lab = (iso: string) => periodLabel(iso, p.basis);
  const name = pr?.name ?? ra?.name ?? p.ticker;
  const rev = ts.find((t) => t.key === "revenue_growth");
  const cagr = longestCagr(ra?.growth_cagr?.revenue);
  const moved = ts.filter((t) => t.key !== "revenue_growth" && t.change != null);
  const failed = p.error instanceof ApiError ? p.error.detail : p.error instanceof Error ? p.error.message : null;
  const fye = pr?.latest_fiscal_year_end ?? ra?.latest_fiscal_year_end;
  const src = ra ?? pr;
  const fetched = fetchedOn(src);
  const v = dcf?.data.valuation;
  const notes = [...new Set([...notesOf(pr), ...notesOf(ra)])];
  return (
    <Rail>
      <RailHead id={`company · ${nodeId.ticker(p.ticker)}${pr?.cik ? ` · CIK ${pr.cik}` : ""}`} title={name} />
      {pr && (
        <Figures
          items={[
            { label: pr.price_as_of ? `Price ${fmtDate(pr.price_as_of, "short")}` : "Price", value: `$${fmtNum(pr.price, 2)}` },
            { label: "Market cap", value: money(pr.market_cap) },
            { label: "FY end", value: fmtDate(pr.latest_fiscal_year_end, "short-year") },
          ]}
        />
      )}
      <Reading
        paras={[
          p.loading && !ra && !p.error && <>Reading {p.ticker}'s filings.</>,
          !!p.error && !ra && (
            <>
              The server could not read {p.ticker}'s SEC filings{failed ? `: ${failed}` : ""}. There is no history to draw, and nothing here is filled in for it.
            </>
          ),
          fye && (
            <>
              <b>{name}</b>'s latest fiscal year ended {fmtDate(fye)}
              {ra && (
                <>
                  ; its latest ratios are for the {ra.latest.basis === "ttm" ? "twelve months" : "fiscal year"} to {fmtDate(ra.latest.period_end)}
                </>
              )}
              .
            </>
          ),
          rev && (
            <>
              Revenue {rev.latest.v > 0 ? "grew" : rev.latest.v < 0 ? "fell" : "was flat, at"} <b>{fmtPct(Math.abs(rev.latest.v), 1)}</b> in {lab(rev.latest.period)}
              {rev.pts.length > 1 && rev.first.period !== rev.latest.period && <>, against {fmtSignedPct(rev.first.v, 1)} in {lab(rev.first.period)}</>}
              {cagr && <>; it compounded at {fmtSignedPct(cagr.value, 1)} a year over the last {fmtNum(cagr.years, 0)} fiscal {cagr.years === 1 ? "year" : "years"}</>}.
            </>
          ),
          moved.length > 0 && (
            <>
              From {lab(moved[0].first.period)} to {lab(moved[0].latest.period)}:{" "}
              {moved.map((t, i) => (
                <span key={t.key}>
                  {i > 0 && "; "}
                  {t.name} {direction(t.change) === "held" ? "held at" : `${direction(t.change)} from ${fmtPct(t.first.v, 1)} to`} {fmtPct(t.latest.v, 1)}
                </span>
              ))}
              .
            </>
          ),
          v && v.value_per_share != null && v.price != null && v.upside != null && (
            <>
              On the DCF tab's {dcf.overridden ? "overridden" : "derived"} inputs a share is worth <b>${fmtNum(v.value_per_share, 2)}</b> against a price of ${fmtNum(v.price, 2)}, {fmtPct(Math.abs(v.upside), 1)} {v.upside < 0 ? "below" : "above"} it
              {v.terminal_share != null && <>; {fmtPct(v.terminal_share, 0)} of the enterprise value is the terminal value</>}.
            </>
          ),
          sourcesOf(src).length > 0 && (
            <>
              The figures are read from {sourcesOf(src).join(", ")}
              {fetched && <>, fetched {fmtDate(fetched.slice(0, 10))}</>}
              {pr?.shares_outstanding_as_of && <>; the share count is as of {fmtDate(pr.shares_outstanding_as_of)}</>}.
            </>
          ),
        ]}
      />
      {ts.length > 0 && (
        <>
          <p className="in-dim">Nothing is selected. Pick a measure: its line in the figure, its name here or above the figure, or its row on the Ratios tab.</p>
          <MeasureKeys tracks={ts} sel={null} pick={p.pick} />
        </>
      )}
      <Lineage id={nodeId.ticker(p.ticker)} what={p.ticker} />
      <FilingsTrack ticker={p.ticker} />
      <Caveats notes={notes} />
      <Method source={sourceLine(src)} lines={[...new Map([...Object.entries(pr?.method ?? {}), ...Object.entries(ra?.method ?? {})])]} />
    </Rail>
  );
}

export function CompanyRail(p: CompanyRailProps) {
  return p.selected ? <MeasureReading p={p} t={p.selected} /> : <PageReading p={p} />;
}
