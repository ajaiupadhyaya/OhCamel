/**
 * Rates & Macro's reading. With a maturity selected: its yield today, its change against each comparison date, the
 * 2-year and the 10-year against it, and where its level sits in its own history when the dashboard carries the
 * series. With another FRED indicator selected: what the dashboard says about it. With nothing selected: the curve
 * in a few sentences. Every number is interpolated from the responses the page already holds.
 */
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Sparkline } from "../../components";
import { Caveats, Chips, Figures, Lineage, Method, RangeBar, Rail, RailHead, RailSection, Reading, lineageOf, nodeId, useMachineGraph, type Figure } from "../../instrument";
import { ApiError } from "../../lib/api";
import { fmtDate, fmtNum, fmtPctPoints } from "../../lib/format";
import type { Envelope } from "../../lib/types";
import { tenorLabel } from "./derive";
import { CATEGORY_LABEL, TRANSFORM_LABEL } from "./info";
import { TREASURY_SERIES, agoWords, curveFacts, nth, tenorFacts, tenorWords, type CurveFacts, type TenorFacts } from "./model";
import { fmtUnits } from "./shared";
import type { CurveOut, Dashboard, DashboardRow } from "./types";

const bp = (v: number, signed = true) => `${fmtNum(v, 0, { signed })} bp`;
const absBp = (v: number) => bp(Math.abs(v), false);
const notesOf = (e: Envelope | undefined): string[] => (Array.isArray(e?.notes) ? e.notes : e?.notes ? [e.notes] : []);
const FREQ: Record<string, string> = { D: "daily", W: "weekly", M: "monthly", Q: "quarterly" };
const HORIZON: [("1M" | "3M" | "1Y"), string][] = [
  ["1M", "over a month"],
  ["3M", "over three months"],
  ["1Y", "over a year"],
];

function sourceLine(e: Envelope | undefined): ReactNode {
  const src = [...new Set((e?.provenance ?? []).map((p) => p.source).filter(Boolean))];
  const fetched = (e?.provenance ?? []).map((p) => p.fetched_at ?? "").sort().pop();
  if (!src.length) return undefined;
  return `source ${src.join(", ")}${fetched ? ` · fetched ${fetched.slice(0, 16).replace("T", " ")}Z` : ""}`;
}

/** The response's method strings; a nested table (the dashboard's transform dictionary) is left to Methodology. */
function methodLines(method: Record<string, unknown> | undefined): [string, ReactNode][] {
  const out: [string, ReactNode][] = [];
  for (const [k, v] of Object.entries(method ?? {})) {
    if (Array.isArray(v)) out.push([k, v.join("; ")]);
    else if (typeof v === "string" || typeof v === "number") out.push([k, String(v)]);
  }
  return out;
}

/** "In the machine", only when the machine's graph carries a node for the series. */
function MachineLineage({ id }: { id: string }) {
  const g = useMachineGraph();
  const node = nodeId.fred(id);
  if (!g.data || !lineageOf(g.data, node)) return null;
  return <Lineage id={node} what={id} />;
}

const explorerHref = (id: string, transform?: string) => `/macro?tab=explorer&ids=${encodeURIComponent(id)}${transform && transform !== "level" ? `&tr=${encodeURIComponent(transform)}` : ""}&sel=${encodeURIComponent(id)}`;

const rowOk = (r: DashboardRow | undefined): r is DashboardRow => !!r && !r.error && r.latest != null;

/** Where the latest value sits in the dashboard's percentile window, as a sentence; false when it is not carried. */
function percentileLine(r: DashboardRow | undefined): ReactNode {
  if (!rowOk(r) || r.percentile_10y == null || !r.percentile_window) return false;
  const w = r.percentile_window;
  return (
    <>
      FRED's last {r.id} print, {fmtUnits(r.latest, r.units)} on {fmtDate(r.date)}, is at the <b>{nth(Math.round(r.percentile_10y * 100))} percentile</b> of its {fmtNum(w.n, 0)} observations from {fmtDate(w.start, "month")} to {fmtDate(w.end, "month")}
      {r.history_min != null && r.history_max != null && <>, which ranged from {fmtUnits(r.history_min, r.units)} to {fmtUnits(r.history_max, r.units)}</>}.
    </>
  );
}

function TenorReading({ f, curve, row, pick }: { f: TenorFacts; curve: CurveOut; row: DashboardRow | undefined; pick: (id: string) => void }) {
  const series = f.id in TREASURY_SERIES ? f.id : null;
  const figs: Figure[] = [{ label: `Par ${fmtDate(f.date, "short")}`, value: fmtPctPoints(f.y) }, ...f.changes.slice(0, 2).map((c) => ({ label: `vs ${c.label}`, value: bp(c.bp) }))];
  return (
    <Rail>
      <RailHead id={`${series ? `series · ${nodeId.fred(series)}` : "maturity"} · Treasury par curve`} title={`${tenorWords(f.t)} Treasury`} />
      <Figures items={figs} />
      {f.ties.length > 0 && (
        <RailSection title="Against it">
          <Chips label="Against it" items={f.ties.map((t) => ({ key: t.id, label: tenorLabel(t.t), note: bp(t.bp), onClick: () => pick(t.id), title: `Select the ${tenorWords(t.t)}` }))} />
        </RailSection>
      )}
      {rowOk(row) && row.history_min != null && row.history_max != null && (
        <RailSection title="In its percentile window">
          <RangeBar lo={row.history_min} hi={row.history_max} value={row.latest!} loLabel={fmtUnits(row.history_min, row.units)} hiLabel={fmtUnits(row.history_max, row.units)} />
        </RailSection>
      )}
      <Reading
        paras={[
          <>
            The <b>{tenorWords(f.t)}</b> Treasury par yield was <b>{fmtPctPoints(f.y)}</b> on {fmtDate(f.date)}.
            {f.changes.map((c, i) => (
              <span key={c.label}>
                {" "}
                {i === 0 ? "That is" : "It is"} {c.bp === 0 ? "unchanged" : <>{absBp(c.bp)} {c.bp > 0 ? "higher" : "lower"}</>} than {agoWords(c.label)}
                {c.date && <> ({fmtDate(c.date)})</>}.
              </span>
            ))}
          </>,
          f.ties.length > 0 && (
            <>
              {f.ties.map((t, i) => (
                <span key={t.id}>
                  {i > 0 && " "}The {tenorWords(t.t)} yields {t.bp === 0 ? "the same" : <>{absBp(t.bp)} {t.bp > 0 ? "more" : "less"}</>}
                  {t.bp !== 0 && " than it"}.
                </span>
              ))}
              {f.ties.some((t) => (t.t > f.t ? t.bp < 0 : t.bp > 0)) && <> A longer maturity yielding less than a shorter one is an inversion; the dashed tie in the figure marks it.</>}
            </>
          ),
          f.n > 1 && (
            <>
              Of the {f.n} maturities quoted it has the {f.rank === 1 ? "highest" : f.rank === f.n ? "lowest" : `${nth(f.rank)} highest`} yield.
            </>
          ),
          percentileLine(row),
        ]}
      />
      {series && (
        <p className="in-open">
          <Link to={explorerHref(series)}>Open its history in the explorer →</Link>
        </p>
      )}
      {series && <MachineLineage id={series} />}
      <Caveats notes={notesOf(curve)} />
      <Method source={sourceLine(curve)} lines={methodLines(curve.method)} />
    </Rail>
  );
}

function SeriesReading({ row, dash, curveGap }: { row: DashboardRow; dash: Dashboard; curveGap?: ReactNode }) {
  const good = !row.error && row.latest != null;
  const spark = row.sparkline;
  const changes = HORIZON.map(([k, words]) => [k, words, row.change?.[k]] as const).filter((c): c is readonly ["1M" | "3M" | "1Y", string, number] => c[2] != null);
  return (
    <Rail>
      <RailHead id={`series · ${nodeId.fred(row.id)} · ${CATEGORY_LABEL[row.category] ?? row.category}`} title={row.name} />
      {good && (
        <Figures
          items={[
            { label: `Last ${fmtDate(row.date, "short")}`, value: fmtUnits(row.latest, row.units) },
            ...(["1M", "1Y"] as const).map((k) => ({ label: k, value: fmtUnits(row.change?.[k], row.units, { signed: true, change: true }) })),
          ]}
        />
      )}
      {good && spark && spark.values.length > 2 && (
        <>
          <Sparkline className="in-rail-spark" values={spark.values} width={360} height={64} area={false} strokeWidth={1.25} title={`${row.id}, ${fmtDate(spark.index[0], "month")} to ${fmtDate(spark.index[spark.index.length - 1], "month")}`} />
          <div className="in-idline">
            {fmtDate(spark.index[0], "month")} to {fmtDate(spark.index[spark.index.length - 1], "month")}
          </div>
        </>
      )}
      {good && row.history_min != null && row.history_max != null && (
        <RailSection title="In its percentile window">
          <RangeBar lo={row.history_min} hi={row.history_max} value={row.latest!} loLabel={fmtUnits(row.history_min, row.units)} hiLabel={fmtUnits(row.history_max, row.units)} />
        </RailSection>
      )}
      <Reading
        paras={[
          curveGap,
          good ? (
            <>
              <b>{row.name}</b> last read <b>{fmtUnits(row.latest, row.units)}</b> on {fmtDate(row.date)}.
              {changes.length > 0 && (
                <>
                  {" "}
                  It moved{" "}
                  {changes.map(([k, words, v], i) => (
                    <span key={k}>
                      {i > 0 && (i === changes.length - 1 ? " and " : ", ")}
                      {fmtUnits(v, row.units, { signed: true, change: true })} {words}
                    </span>
                  ))}
                  .
                </>
              )}
            </>
          ) : (
            <>
              FRED did not serve <b>{row.id}</b> ({row.name}){row.error ? `: ${row.error}` : ""}, so the dashboard shows no number for it.
            </>
          ),
          good && percentileLine(row),
          <>
            It is a {FREQ[row.frequency] ?? row.frequency} series in the dashboard's {row.category} group, shown as {(TRANSFORM_LABEL[row.transform] ?? row.transform).toLowerCase()}
            {dash.transforms?.[row.transform] ? ` (${dash.transforms[row.transform]})` : ""}.
          </>,
        ]}
      />
      {good && (
        <p className="in-open">
          <Link to={explorerHref(row.id, row.transform)}>Open it in the explorer →</Link>
        </p>
      )}
      <MachineLineage id={row.id} />
      <Caveats notes={notesOf(dash)} />
      <Method source={sourceLine(dash)} lines={methodLines((dash as { method?: Record<string, unknown> }).method)} />
    </Rail>
  );
}

function curveSentences(f: CurveFacts): ReactNode[] {
  return [
    <>
      The Treasury par curve of <b>{fmtDate(f.date)}</b> runs from {fmtPctPoints(f.short.y)} at the {tenorWords(f.short.t)} to {fmtPctPoints(f.long.y)} at the {tenorWords(f.long.t)}, across {f.n} maturities.
    </>,
    f.s2s10 != null && (
      <>
        The 10-year yields <b>{absBp(f.s2s10)}</b> {f.s2s10 < 0 ? "less" : "more"} than the 2-year, so the curve is <b>{f.s2s10 < 0 ? "inverted" : f.s2s10 === 0 ? "flat" : "upward sloping"}</b> between them.
        {f.s3m10y != null && (
          <>
            {" "}
            Against the 3-month it is {absBp(f.s3m10y)} {f.s3m10y < 0 ? "lower, an inversion" : "higher"}.
          </>
        )}
      </>
    ),
    ...f.moves.map((m) => (
      <>
        Against {agoWords(m.label)}
        {m.date && <> ({fmtDate(m.date)})</>}, the {tenorWords(m.t)} changed most: <b>{bp(m.bp)}</b>.
      </>
    )),
    ...f.failed.map((x) => (
      <>
        No curve was found for {x.label}: {x.error}.
      </>
    )),
  ];
}

export interface RailQuery<T> {
  data: T | undefined;
  isLoading: boolean;
  error: unknown;
}

const reason = (e: unknown): string => (e instanceof ApiError ? e.detail || e.message : e instanceof Error ? e.message : "the request failed");

function dashSentence(d: Dashboard | undefined): ReactNode {
  if (!d?.series.length) return false;
  const good = d.series.filter(rowOk);
  const last = good.map((r) => r.date).filter((x): x is string => !!x).sort().pop();
  return (
    <>
      The dashboard has a current reading for {good.length} of its {d.series.length} FRED indicators{last ? <>, the latest observed on {fmtDate(last)}</> : null}.
    </>
  );
}

function PageReading({ curve, dash }: { curve: RailQuery<CurveOut>; dash: RailQuery<Dashboard> }) {
  const f = curveFacts(curve.data);
  const figs: Figure[] = f
    ? [
        ...(f.y2 != null ? [{ label: "2Y", value: fmtPctPoints(f.y2) }] : []),
        ...(f.y10 != null ? [{ label: "10Y", value: fmtPctPoints(f.y10) }] : []),
        ...(f.s2s10 != null ? [{ label: "2s10s", value: bp(f.s2s10), tone: f.s2s10 < 0 ? ("neg" as const) : undefined }] : []),
      ]
    : [];
  return (
    <Rail>
      <RailHead id={`page · rates & macro${f ? ` · ${f.n} maturities` : ""}`} title="The Treasury curve through time" />
      {figs.length > 0 && <Figures items={figs} />}
      <Reading
        paras={[
          ...(f ? curveSentences(f) : []),
          !f && curve.isLoading && <>Reading the Treasury curve…</>,
          !f && !curve.isLoading && !!curve.error && <>The Treasury curve is unavailable, so no curve is drawn: {reason(curve.error)}.</>,
          !f && !curve.isLoading && !curve.error && !!curve.data && <>The curve response quotes no maturity, so no curve is drawn.</>,
          dash.isLoading ? <>Reading the dashboard…</> : dash.error && !dash.data ? <>The dashboard is unavailable: {reason(dash.error)}.</> : dashSentence(dash.data),
        ]}
      />
      <p className="in-dim">Nothing is selected. Pick a maturity on the curve or in the Curve tab's change table, or any indicator in the dashboard's tables, to light it everywhere and read it here.</p>
      <Caveats notes={notesOf(curve.data)} />
      {curve.data && <Method source={sourceLine(curve.data)} lines={methodLines(curve.data.method)} />}
    </Rail>
  );
}

function Unknown({ sel, curve, dash }: { sel: string; curve: RailQuery<CurveOut>; dash: RailQuery<Dashboard> }) {
  const tenor = sel in TREASURY_SERIES;
  const waiting = (tenor && curve.isLoading) || dash.isLoading;
  return (
    <Rail>
      <RailHead id={`series · ${nodeId.fred(sel)}`} title={sel} />
      <Reading
        paras={[
          waiting && <>Reading {sel}…</>,
          !waiting && tenor && !!curve.error && (
            <>
              {sel} is the {tenorWords(TREASURY_SERIES[sel])} Treasury, a point on the curve, and the curve is unavailable: {reason(curve.error)}.
            </>
          ),
          !waiting && tenor && !curve.error && <>{sel} is the {tenorWords(TREASURY_SERIES[sel])} Treasury, and the curve shown does not quote that maturity.</>,
          !waiting && !tenor && <>Neither the curve nor the dashboard carries a series called {sel}, so there is nothing to read about it here.</>,
        ]}
      />
      <p className="in-open">
        <Link to={explorerHref(sel)}>Ask FRED for it in the explorer →</Link>
      </p>
      <MachineLineage id={sel} />
    </Rail>
  );
}

export function MacroRail({ sel, curve, dash, pick }: { sel: string | null; curve: RailQuery<CurveOut>; dash: RailQuery<Dashboard>; pick: (id: string) => void }) {
  if (sel == null) return <PageReading curve={curve} dash={dash} />;
  const row = dash.data?.series.find((r) => r.id === sel);
  const f = tenorFacts(curve.data, sel);
  if (f && curve.data) return <TenorReading f={f} curve={curve.data} row={row} pick={pick} />;
  if (row && dash.data) {
    const gap =
      sel in TREASURY_SERIES &&
      (curve.isLoading ? (
        <>The curve is still being read, so this is what the dashboard says about the series.</>
      ) : curve.error ? (
        <>The curve is unavailable ({reason(curve.error)}), so this is what the dashboard says about the series.</>
      ) : (
        false
      ));
    return <SeriesReading row={row} dash={dash.data} curveGap={gap} />;
  }
  return <Unknown sel={sel} curve={curve} dash={dash} />;
}
