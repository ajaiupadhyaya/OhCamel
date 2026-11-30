/**
 * Ticker's reading: with a day selected (the last session, the worst or the best of the window), what that day was
 * and where it stands among the window's sessions; with nothing selected, the tape in a few sentences. Every number
 * is interpolated from the history and overview responses the page already holds.
 */
import type { ReactNode } from "react";
import { Caveats, Figures, Lineage, Method, Rail, RailHead, Reading, nodeId, selClass } from "../../instrument";
import { ApiError } from "../../lib/api";
import { fmtDate, fmtNum, fmtPct, fmtSignedPct } from "../../lib/format";
import type { Envelope } from "../../lib/types";
import type { Overview, OverviewRow } from "../markets/data";
import { DAY_KEYS, DAY_WORD, dayOf, standing, type Day, type DayKey, type Tape } from "./model";

const neg = (v: number | null | undefined) => (v != null && v < 0 ? ("neg" as const) : undefined);
const notesOf = (e: Envelope | undefined): string[] => (!e?.notes ? [] : Array.isArray(e.notes) ? e.notes : [e.notes]);
const sessions = (n: number) => `${fmtNum(n, 0)} ${n === 1 ? "session" : "sessions"}`;

const TITLE: Record<DayKey, string> = { last: "The last session", worst: "The worst day in the window", best: "The best day in the window" };
const HORIZONS: [keyof OverviewRow, string, string][] = [
  ["ret_1m", "1M", "over the month"],
  ["ret_ytd", "YTD", "this year"],
  ["ret_1y", "1Y", "over one year"],
  ["ret_3y_ann", "3Y ann", "a year over three years"],
];

function sourceLine(e: Envelope | undefined): ReactNode {
  const prov = e?.provenance ?? [];
  const src = [...new Set(prov.map((p) => p.source).filter(Boolean))];
  if (!src.length) return undefined;
  const fetched = prov.map((p) => p.fetched_at ?? "").sort().pop();
  return `source ${src.join(", ")}${fetched ? ` · fetched ${fetched.slice(0, 16).replace("T", " ")}Z` : ""}`;
}

export interface TickerRailProps {
  ticker: string;
  name: string | undefined;
  range: string;
  /** The window on screen: its first and last dates. */
  window: { first: string; last: string } | null;
  tape: Tape | null;
  /** The window's annualised volatility and worst fall from a peak, as the WINDOW cell shows them. */
  stats: { vol: number; maxDrawdown: number; total: number } | null;
  row: OverviewRow | undefined;
  overview: Overview | undefined;
  history: Envelope | undefined;
  loading: boolean;
  error: unknown;
  sel: DayKey | null;
  pick: (key: DayKey) => void;
}

/** The three days as buttons: the same things the scope rules off, in the ledger and in the reading. */
export function DayPicks({ tape, sel, pick }: { tape: Tape; sel: string | null; pick: (key: DayKey) => void }) {
  return (
    <div className="tk-days" role="group" aria-label="Days ruled on the figure">
      {DAY_KEYS.map((key) => {
        const d = dayOf(tape, key);
        if (!d) return null;
        return (
          <button key={key} type="button" data-sel className={`tk-day ${selClass(sel, key)}`} aria-pressed={sel === key} onClick={() => pick(key)}>
            <span className="tk-day-k">{DAY_WORD[key]}</span>
            <span className={`tk-day-v num${d.r < 0 ? " loss" : ""}`}>{fmtSignedPct(d.r, 2)}</span>
            <span className="tk-day-d num">{fmtDate(d.date, "short-year").toUpperCase()}</span>
          </button>
        );
      })}
    </div>
  );
}

function DayReading({ p, day, dayKey }: { p: TickerRailProps; day: Day; dayKey: DayKey }) {
  const t = p.tape!;
  const st = standing(t, day);
  const sds = t.sd != null && t.sd > 0 ? Math.abs(day.r) / t.sd : null;
  const isAlso = (k: DayKey) => k !== dayKey && dayOf(t, k)?.date === day.date;
  return (
    <Rail>
      <RailHead id={`day · ${nodeId.ticker(p.ticker)} · ${fmtDate(day.date, "iso")}`} title={TITLE[dayKey]} />
      <Figures
        items={[
          { label: fmtDate(day.date, "short-year"), value: fmtSignedPct(day.r, 2), tone: neg(day.r) },
          { label: "Adj close", value: fmtNum(day.level, 2) },
          { label: "Daily moves", value: sds != null ? `${fmtNum(sds, 1)}×` : fmtNum(null) },
        ]}
      />
      <Reading
        paras={[
          <>
            On {fmtDate(day.date)} <b>{p.name ?? p.ticker}</b> {day.r < 0 ? "fell" : day.r > 0 ? "rose" : "was unchanged at"} <b>{day.r === 0 ? fmtNum(day.level, 2) : fmtPct(Math.abs(day.r), 2)}</b>
            {day.r !== 0 && <> to an adjusted close of {fmtNum(day.level, 2)}</>}.
          </>,
          st.of > 1 && (
            <>
              Of the {sessions(st.of)} in the {p.range} window, <b>{fmtNum(st.below, 0)}</b> had a lower return and <b>{fmtNum(st.above, 0)}</b> a higher one.
              {isAlso("worst") && <> It is also the worst day of the window.</>}
              {isAlso("best") && <> It is also the best day of the window.</>}
            </>
          ),
          sds != null && (
            <>
              The move was {fmtNum(sds, 1)} times the window's typical daily move of {fmtPct(t.sd, 2)} (the standard deviation of its daily returns).
            </>
          ),
          dayKey !== "last" && t.last && t.last.date !== day.date && (
            <>
              The last session, {fmtDate(t.last.date)}, was {fmtSignedPct(t.last.r, 2)}.
            </>
          ),
        ]}
      />
      <p className="in-dim">Its rule and the bar that holds it are lit in the figure. Press it again, or Esc, to clear.</p>
      <Lineage id={nodeId.ticker(p.ticker)} what={p.ticker} />
      <Caveats notes={notesOf(p.history)} />
      <Method source={sourceLine(p.history)} lines={[["figure", "daily returns of the adjusted closes in the window, computed in the browser"]]} />
    </Rail>
  );
}

function PageReading({ p }: { p: TickerRailProps }) {
  const { tape: t, row: r0, stats } = p;
  const r = r0 && !r0.error ? r0 : undefined;
  const horizons = r ? HORIZONS.filter(([k]) => r[k] != null) : [];
  const failed = p.error instanceof ApiError ? p.error.detail : p.error instanceof Error ? p.error.message : null;
  const notes = [...new Set([...notesOf(p.history), ...notesOf(p.overview), ...(r0?.error ? [r0.error] : [])])];
  return (
    <Rail>
      <RailHead id={`series · ${nodeId.ticker(p.ticker)}${p.window ? ` · ${p.range} window` : ""}`} title={p.name ?? p.ticker} />
      {(r || t?.last) && (
        <Figures
          items={[
            { label: r?.as_of ? `Close ${fmtDate(r.as_of, "short")}` : "Close", value: fmtNum(r?.last ?? t?.last?.level, 2) },
            { label: "1D", value: fmtSignedPct(r?.ret_1d ?? t?.last?.r), tone: neg(r?.ret_1d ?? t?.last?.r) },
            { label: `Vol ${p.range} ann`, value: fmtPct(stats?.vol, 1) },
          ]}
        />
      )}
      {horizons.length > 0 && r && <Figures small items={horizons.map(([k, label]) => ({ label, value: fmtSignedPct(r[k] as number, 1), tone: neg(r[k] as number) }))} />}
      <Reading
        paras={[
          p.loading && !t && <>Reading {p.ticker}'s price history.</>,
          !!p.error && !t && <>The price history for {p.ticker} could not be read{failed ? `: ${failed}` : ""}. There is nothing to draw.</>,
          r && r.last != null && (
            <>
              <b>{p.name ?? p.ticker}</b> closed at <b>{fmtNum(r.last, 2)}</b>
              {r.as_of && <> on {fmtDate(r.as_of)}</>}
              {r.ret_1d != null && <>, {fmtSignedPct(r.ret_1d)} on the day</>}.
              {horizons.length > 0 && <> It returned {horizons.map(([k, , words], i) => `${i ? (i === horizons.length - 1 ? " and " : ", ") : ""}${fmtSignedPct(r[k] as number, 1)} ${words}`).join("")}.</>}
            </>
          ),
          stats && p.window && (
            <>
              Over the {p.range} window, {fmtDate(p.window.first)} to {fmtDate(p.window.last)}, it returned {fmtSignedPct(stats.total, 1)} with a realized volatility of <b>{fmtPct(stats.vol, 1)}</b> a year
              {r?.vol_1m_ann != null && <> ({fmtPct(r.vol_1m_ann, 1)} over the last month, from the server)</>}
              {stats.maxDrawdown < 0 && <>, and at its worst stood {fmtPct(Math.abs(stats.maxDrawdown), 1)} below a prior peak</>}.
            </>
          ),
          t?.worst && t.best && t.days.length > 1 && (
            <>
              Its worst day in the window was <b>{fmtSignedPct(t.worst.r, 2)}</b> on {fmtDate(t.worst.date)} and its best <b>{fmtSignedPct(t.best.r, 2)}</b> on {fmtDate(t.best.date)}. It rose on {fmtNum(t.up, 0)} of {sessions(t.days.length)} and fell on {fmtNum(t.down, 0)}.
            </>
          ),
          t && t.days.length > 0 && <>The figure counts those sessions by the size of their return; bars left of zero are down days.</>,
        ]}
      />
      {t && t.days.length > 0 && (
        <>
          <p className="in-dim">Nothing is selected. Pick the last session, the worst day or the best day, on the figure, here, or under the daily-returns cell below.</p>
          <DayPicks tape={t} sel={p.sel} pick={p.pick} />
        </>
      )}
      <Lineage id={nodeId.ticker(p.ticker)} what={p.ticker} />
      <Caveats notes={notes} />
      <Method source={sourceLine(p.history) ?? sourceLine(p.overview)} lines={[...Object.entries(p.overview?.method ?? {}), ["window figures", "computed in the browser from the adjusted closes; no risk-free rate subtracted"]]} />
    </Rail>
  );
}

export function TickerRail(p: TickerRailProps) {
  const day = p.sel && p.tape ? dayOf(p.tape, p.sel) : null;
  return day && p.sel ? <DayReading p={p} day={day} dayKey={p.sel} /> : <PageReading p={p} />;
}
