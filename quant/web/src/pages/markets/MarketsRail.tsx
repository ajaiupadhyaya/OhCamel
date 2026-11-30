/**
 * Markets' reading: with an instrument selected, what it is and did and where it sits in the machine; with nothing
 * selected, the page in a few sentences. Every number is interpolated from the responses the page already holds.
 */
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Sparkline } from "../../components";
import { Caveats, Chips, Figures, Lineage, Method, RangeBar, Rail, RailHead, RailSection, Reading, nodeId } from "../../instrument";
import { fmtDate, fmtNum, fmtPct, fmtSignedPct } from "../../lib/format";
import type { FredExplorer } from "../macro/types";
import { PERIODS, type Overview, type OverviewRow, type PeriodKey } from "./data";
import { isLevel, meanCorrelation, peersOf, rankOf, type Entry } from "./model";
import { spread2s10s } from "./Rates";

type Period = (typeof PERIODS)[number];
const HORIZONS: [keyof OverviewRow, string][] = [...PERIODS.map((p) => [p.key, p.label] as [keyof OverviewRow, string]), ["ret_3y_ann", "3Y ann"]];

const neg = (v: number | null | undefined) => (v != null && v < 0 ? ("neg" as const) : undefined);
const abs = (v: number | null | undefined, d = 1) => fmtPct(v == null ? v : Math.abs(v), d);
const rho = (v: number) => fmtNum(Math.abs(v) < 0.005 ? 0 : v, 2);
const words = (a: string[]) => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}`);
const notesOf = (o: Overview): string[] => (Array.isArray(o.notes) ? o.notes : o.notes ? [o.notes] : []);

function sourceLine(o: Overview): ReactNode {
  const src = [...new Set((o.provenance ?? []).map((p) => p.source).filter(Boolean))];
  const fetched = (o.provenance ?? []).map((p) => p.fetched_at ?? "").sort().pop();
  if (!src.length) return undefined;
  return `source ${src.join(", ")}${fetched ? ` · fetched ${fetched.slice(0, 16).replace("T", " ")}Z` : ""}`;
}
const methodLines = (o: Overview): [string, ReactNode][] => Object.entries(o.method ?? {});

function InstrumentReading({ entry, period, corr, pick }: { entry: Entry; period: Period; corr: Map<string, Map<string, number>>; pick: (t: string) => void }) {
  const { row: r, group: g } = entry;
  const key = period.key as PeriodKey;
  const peers = peersOf(corr, r.ticker);
  const level = isLevel(r.ticker);
  const spark = r.sparkline?.values ?? [];
  const sm: [string, number | null | undefined][] = [
    ["20", r.sma20_pos],
    ["50", r.sma50_pos],
    ["200", r.sma200_pos],
  ];
  const above = sm.filter(([, v]) => v != null && v >= 0).map(([d]) => d);
  const below = sm.filter(([, v]) => v != null && v < 0).map(([d]) => d);
  const members = g.rows.filter((x) => !x.error);
  const byRet = rankOf(members, r.ticker, (x) => x[key] as number | null | undefined);
  const byVol = rankOf(members, r.ticker, (x) => x.vol_1m_ann);
  const n = g.correlation_1y?.n_obs;
  const caveats = notesOf(g).filter((note) => note.includes(r.ticker));

  return (
    <Rail>
      <RailHead id={`series · ${nodeId.ticker(r.ticker)} · ${g.label}`} title={r.name} />
      <Figures
        items={[
          { label: `Close ${fmtDate(r.as_of, "short")}`, value: fmtNum(r.last, 2) },
          { label: period.label, value: fmtSignedPct(r[key] as number | null | undefined), tone: level ? undefined : neg(r[key] as number | null | undefined) },
          { label: "Vol 1M ann", value: fmtPct(r.vol_1m_ann, 1) },
        ]}
      />
      {spark.length > 1 && (
        <>
          <Sparkline className="in-rail-spark" values={spark} width={360} height={64} area={false} strokeWidth={1.25} title={`${r.ticker} closes, last ${spark.length} sessions`} />
          <div className="in-idline">closes, last {spark.length} sessions</div>
        </>
      )}
      <Figures small items={HORIZONS.map(([k, label]) => ({ label, value: fmtSignedPct(r[k] as number | null | undefined, 1), tone: level ? undefined : neg(r[k] as number | null | undefined), current: k === key }))} />
      {r.low_52w != null && r.high_52w != null && r.last != null && (
        <RailSection title="52-week range">
          <RangeBar lo={r.low_52w} hi={r.high_52w} value={r.last} loLabel={fmtNum(r.low_52w, 2)} hiLabel={fmtNum(r.high_52w, 2)} />
        </RailSection>
      )}
      <RailSection title="Against its averages">
        <Figures small items={sm.map(([d, v]) => ({ label: `${d}-day`, value: fmtSignedPct(v, 1), tone: neg(v) }))} />
      </RailSection>
      {peers.length > 0 && (
        <RailSection title="Moves most with">
          <Chips label="Moves most with" items={peers.slice(0, 6).map(([t, v]) => ({ key: t, label: t, note: rho(v), onClick: () => pick(t) }))} />
        </RailSection>
      )}
      <Reading
        paras={[
          <>
            <b>{r.name}</b> closed at <b>{fmtNum(r.last, 2)}</b> on {fmtDate(r.as_of)}: {fmtSignedPct(r.ret_1d)} on the day, {fmtSignedPct(r.ret_1m, 1)} over the month and {fmtSignedPct(r.ret_ytd, 1)} this year.
          </>,
          r.dist_52w_high != null && r.dist_52w_low != null && (
            <>
              It sits {abs(r.dist_52w_high)} below its 52-week high of {fmtNum(r.high_52w, 2)} and {abs(r.dist_52w_low)} above the low.
              {above.length + below.length > 0 && (
                <>
                  {" "}
                  It is {above.length > 0 && `above its ${words(above)}-day average${above.length > 1 ? "s" : ""}`}
                  {above.length > 0 && below.length > 0 && " and "}
                  {below.length > 0 && `below its ${words(below)}-day average${below.length > 1 ? "s" : ""}`}.
                </>
              )}
            </>
          ),
          members.length > 1 && byRet != null && byVol != null && (
            <>
              Among the {members.length} in {g.label} it ranks <b>{byRet}</b> by {period.long} return and <b>{byVol}</b> by one-month volatility ({fmtPct(r.vol_1m_ann, 1)} annualised).
            </>
          ),
          peers.length > 0 ? (
            <>
              {n ? `Over the last ${n} sessions it` : "It"} moved most with {words(peers.slice(0, 3).map(([t, v]) => `${t} (${rho(v)})`))}, and least with {peers[peers.length - 1][0]} ({rho(peers[peers.length - 1][1])}).
            </>
          ) : (
            <>No correlation is published for it here: it is not in a group with a second member.</>
          ),
          level && <>It is an index level, not a price that can be held, so it has no place on the return axis above; its row is in the ledger.</>,
        ]}
      />
      <p className="in-open">
        <Link to={`/ticker/${encodeURIComponent(r.ticker)}`}>Open its chart →</Link>
      </p>
      <Lineage id={nodeId.ticker(r.ticker)} what={r.ticker} />
      <Caveats notes={caveats} />
      <Method source={sourceLine(g)} lines={methodLines(g)} />
    </Rail>
  );
}

export interface PageData {
  hero?: Overview;
  vix?: Overview;
  sectors?: Overview;
  basket?: Overview;
  tsy?: FredExplorer;
  count: number;
}

function PageReading({ d, period }: { d: PageData; period: Period }) {
  const key = period.key as PeriodKey;
  const val = (r: OverviewRow) => r[key] as number | null | undefined;
  const ranked = (o?: Overview) => (o?.rows ?? []).filter((r) => !r.error && val(r) != null).sort((a, b) => (val(b) as number) - (val(a) as number));
  const sec = ranked(d.sectors);
  const bk = ranked(d.basket);
  const spy = d.hero?.rows.find((r) => r.ticker === "SPY" && !r.error);
  const vix = d.vix?.rows.find((r) => !r.error);
  const mc = meanCorrelation(d.sectors);
  const s = d.tsy ? spread2s10s(d.tsy) : null;
  const y2 = d.tsy?.summary.DGS2;
  const y10 = d.tsy?.summary.DGS10;
  const notes = [d.hero, d.vix, d.sectors, d.basket].flatMap((o) => (o ? notesOf(o) : []));
  const first = d.sectors ?? d.hero ?? d.basket;
  return (
    <Rail>
      <RailHead id={`page · markets · ${d.count} instruments`} title={`Markets, ${period.long} window`} />
      <Reading
        paras={[
          sec.length > 0 && d.sectors && (
            <>
              <b>
                {sec.filter((r) => (val(r) as number) > 0).length} of {sec.length}
              </b>{" "}
              sectors rose over the {period.long} window to {fmtDate(d.sectors.as_of)}. {sec[0].name} led at {fmtSignedPct(val(sec[0]))}; {sec[sec.length - 1].name} was last at {fmtSignedPct(val(sec[sec.length - 1]))}.
            </>
          ),
          spy && (
            <>
              {spy.name} closed at {fmtNum(spy.last, 2)}, {fmtSignedPct(val(spy))} over the window and {abs(spy.dist_52w_high)} below its 52-week high.
              {vix && (
                <>
                  {" "}
                  The VIX closed at <b>{fmtNum(vix.last, 2)}</b>, {fmtSignedPct(val(vix), 1)}.
                </>
              )}
            </>
          ),
          mc && (
            <>
              Over the past year the sectors' average pairwise correlation was <b>{fmtNum(mc.mean, 2)}</b> across {mc.pairs} pairs.
            </>
          ),
          bk.length > 1 && (
            <>
              In the cross-asset basket, {bk[0].ticker} led at {fmtSignedPct(val(bk[0]))} and {bk[bk.length - 1].ticker} trailed at {fmtSignedPct(val(bk[bk.length - 1]))}.
            </>
          ),
          s && y2?.latest != null && y10?.latest != null && (
            <>
              The 10-year Treasury yields {fmtNum(y10.latest, 2)}% and the 2-year {fmtNum(y2.latest, 2)}% as of {fmtDate(s.date)}: the curve is {s.bp < 0 ? "inverted by" : "positive by"} <b>{fmtNum(Math.abs(s.bp), 0)} bp</b>.
            </>
          ),
        ]}
      />
      <p className="in-dim">Nothing is selected. Pick any instrument, in the figure or in any table below, to light it everywhere and read it here.</p>
      <Caveats notes={notes} />
      {first && <Method source={sourceLine(first)} lines={methodLines(first)} />}
    </Rail>
  );
}

export function MarketsRail({ entry, period, corr, pick, page }: { entry: Entry | undefined; period: Period; corr: Map<string, Map<string, number>>; pick: (t: string) => void; page: PageData }) {
  return entry ? <InstrumentReading entry={entry} period={period} corr={corr} pick={pick} /> : <PageReading d={page} period={period} />;
}
