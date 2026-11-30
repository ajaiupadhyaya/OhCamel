/**
 * Rates & Macro's model, pure: the scope (the Treasury par curve now and at the comparison dates, each maturity a
 * point, tied to the 2-year and the 10-year by the spread between them) and the facts the reading is written from.
 * Nothing is computed that the curve response does not carry: a spread is a difference of two of its yields, a
 * change is its own `change_bp`.
 */
import type { ScopeLine, ScopeLink, ScopePoint } from "../../instrument";
import { fmtDate, fmtPctPoints } from "../../lib/format";
import { tenorLabel } from "./derive";
import type { CompareCurve, CurveOut } from "./types";

/** FRED's constant-maturity Treasury series by tenor in years: the table the curve endpoint reads (data/market.py). */
export const TREASURY_SERIES: Readonly<Record<string, number>> = {
  DGS1MO: 1 / 12,
  DGS3MO: 0.25,
  DGS6MO: 0.5,
  DGS1: 1,
  DGS2: 2,
  DGS3: 3,
  DGS5: 5,
  DGS7: 7,
  DGS10: 10,
  DGS20: 20,
  DGS30: 30,
};

const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** The FRED series id of a tenor, or null when the curve quotes a maturity FRED has no series for. */
export function seriesOfTenor(t: number): string | null {
  for (const [id, x] of Object.entries(TREASURY_SERIES)) if (near(x, t)) return id;
  return null;
}

/** The selection id of a tenor: its FRED series id, so the same selection lights its dashboard and explorer rows. */
export const tenorId = (t: number): string => seriesOfTenor(t) ?? `UST:${tenorLabel(t)}`;

/** "10-year", "3-month": a tenor in words. */
export function tenorWords(t: number): string {
  const l = tenorLabel(t);
  return l.endsWith("M") ? `${l.slice(0, -1)}-month` : `${l.slice(0, -1)}-year`;
}

/** A comparison token in words: "1M" -> "1 month earlier", "2Y" -> "2 years earlier", an ISO date -> that date. */
export function agoWords(label: string): string {
  const m = /^(\d+)([DWMY])$/i.exec(label.trim());
  if (!m) return `on ${fmtDate(label)}`;
  const unit = { D: "day", W: "week", M: "month", Y: "year" }[m[2].toUpperCase() as "D" | "W" | "M" | "Y"];
  return `${m[1]} ${unit}${m[1] === "1" ? "" : "s"} earlier`;
}

/** The label a comparison line carries at its end: "1M ago", or the date it was asked for. */
export function lineLabel(label: string): string {
  return /^\d+[DWMY]$/i.test(label.trim()) ? `${label.trim().toUpperCase()} ago` : fmtDate(label, "short-year");
}

/** "1st", "2nd", "87th". */
export function nth(n: number): string {
  const s = n % 100 >= 11 && n % 100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th";
  return `${n}${s}`;
}

type HasPar = { par?: { tenors: number[]; yields: (number | null)[] } } | undefined;

/** The par yield at a tenor (exact match), in percent; null when the curve does not quote it. */
export function parAt(c: HasPar, t: number): number | null {
  const i = c?.par?.tenors.findIndex((x) => near(x, t)) ?? -1;
  const v = i >= 0 ? c!.par!.yields[i] : null;
  return finite(v) ? v : null;
}

/** The change at a tenor against a comparison curve, in basis points, as the response states it. */
export function changeAt(c: CompareCurve, t: number): number | null {
  const hit = Object.entries(c.change_bp ?? {}).find(([k]) => near(+k, t));
  return hit && finite(hit[1]) ? hit[1] : null;
}

/** `long` minus `short` in basis points; null unless the curve quotes both. */
export function spreadBp(d: HasPar, long: number, short: number): number | null {
  const a = parAt(d, long);
  const b = parAt(d, short);
  return a != null && b != null ? 100 * (a - b) : null;
}

/** The maturities the scope ties every other one to. */
export const ANCHORS = [2, 10] as const;

/** The tenors of a curve that have a yield and can sit on a log axis, ascending. */
function quoted(c: HasPar): [number, number][] {
  const out: [number, number][] = [];
  c?.par?.tenors.forEach((t, i) => {
    const y = c.par!.yields[i];
    if (finite(t) && t > 0 && finite(y)) out.push([t, y]);
  });
  return out.sort((a, b) => a[0] - b[0]);
}

export interface CurveScope {
  points: ScopePoint[];
  lines: ScopeLine[];
  links: ScopeLink[];
}

/**
 * The scope. x is the maturity in months (log), y the par yield in percent. Today's curve is a line with a
 * selectable point at each maturity; each good comparison curve is a dashed line. A link ties a maturity to the
 * 2-year and to the 10-year; its value is the longer yield minus the shorter, in percentage points, so a negative
 * (dashed) link is an inversion between the two.
 */
export function curveScope(d: CurveOut | undefined): CurveScope {
  const now = quoted(d);
  if (!d || !now.length) return { points: [], lines: [], links: [] };
  const points: ScopePoint[] = now.map(([t, y]) => ({ id: tenorId(t), label: tenorLabel(t), name: `${tenorWords(t)} Treasury, ${fmtPctPoints(y)}`, x: t * 12, y, shape: "circle" }));
  const lines: ScopeLine[] = [{ id: "now", pts: now.map(([t, y]) => [t * 12, y]) }];
  for (const c of d.compare ?? []) {
    const q = c.error ? [] : quoted(c);
    if (q.length > 1) lines.push({ id: `vs:${c.label}`, label: lineLabel(c.label), pts: q.map(([t, y]) => [t * 12, y]), tone: "dim", dashed: true });
  }
  const links: ScopeLink[] = [];
  const done = new Set<string>();
  for (const a of ANCHORS) {
    const ya = parAt(d, a);
    if (ya == null) continue;
    for (const [t, y] of now) {
      if (near(t, a)) continue;
      const [lo, hi] = t < a ? [t, a] : [a, t];
      const key = `${lo}|${hi}`;
      if (done.has(key)) continue;
      done.add(key);
      links.push({ a: tenorId(lo), b: tenorId(hi), v: t < a ? ya - y : y - ya });
    }
  }
  return { points, lines, links };
}

/** The ids tied to `sel` in the scope: the anchors for an ordinary maturity, every maturity for an anchor. */
export function tiedTo(scope: CurveScope, sel: string | null): Set<string> {
  const out = new Set<string>();
  if (sel == null) return out;
  for (const l of scope.links) {
    if (l.a === sel) out.add(l.b);
    else if (l.b === sel) out.add(l.a);
  }
  return out;
}

export interface Move {
  /** The comparison token ("1M", "1Y", an ISO date). */
  label: string;
  /** The date of the comparison curve actually found. */
  date?: string;
  bp: number;
}

export interface TenorFacts {
  id: string;
  t: number;
  /** The curve's date. */
  date: string;
  /** Par yield, percent. */
  y: number;
  /** Change against each comparison curve that quotes this tenor. */
  changes: Move[];
  /** The 2-year and the 10-year against this tenor: `bp` is the other's yield minus this one's. */
  ties: { t: number; id: string; bp: number }[];
  /** 1-based rank by yield among the quoted maturities, highest first. */
  rank: number;
  n: number;
}

/** What the reading says about one maturity; null when today's curve does not quote it. */
export function tenorFacts(d: CurveOut | undefined, id: string | null): TenorFacts | null {
  if (!d || id == null) return null;
  const now = quoted(d);
  const hit = now.find(([t]) => tenorId(t) === id);
  if (!hit) return null;
  const [t, y] = hit;
  const changes: Move[] = [];
  for (const c of d.compare ?? []) {
    const bp = c.error ? null : changeAt(c, t);
    if (bp != null) changes.push({ label: c.label, date: c.date, bp });
  }
  const ties = ANCHORS.filter((a) => !near(a, t)).flatMap((a) => {
    const ya = parAt(d, a);
    return ya == null ? [] : [{ t: a, id: tenorId(a), bp: 100 * (ya - y) }];
  });
  return { id, t, date: d.date, y, changes, ties, rank: 1 + now.filter(([, v]) => v > y).length, n: now.length };
}

export interface CurveFacts {
  date: string;
  n: number;
  short: { t: number; y: number };
  long: { t: number; y: number };
  y2: number | null;
  y10: number | null;
  /** 10-year minus 2-year, basis points. */
  s2s10: number | null;
  /** 10-year minus 3-month, basis points. */
  s3m10y: number | null;
  /** Per comparison curve, the maturity that changed most (by absolute basis points). */
  moves: (Move & { t: number })[];
  /** Comparison dates the server found no curve for, with its reason. */
  failed: { label: string; error: string }[];
}

/** What the reading says about the curve as a whole; null when it has no quoted maturity. */
export function curveFacts(d: CurveOut | undefined): CurveFacts | null {
  const now = quoted(d);
  if (!d || !now.length) return null;
  const moves: CurveFacts["moves"] = [];
  const failed: CurveFacts["failed"] = [];
  for (const c of d.compare ?? []) {
    if (c.error) {
      failed.push({ label: c.label, error: c.error });
      continue;
    }
    let best: { t: number; bp: number } | null = null;
    for (const [t] of now) {
      const bp = changeAt(c, t);
      if (bp != null && (best == null || Math.abs(bp) > Math.abs(best.bp))) best = { t, bp };
    }
    if (best) moves.push({ label: c.label, date: c.date, ...best });
  }
  const [st, sy] = now[0];
  const [lt, ly] = now[now.length - 1];
  return { date: d.date, n: now.length, short: { t: st, y: sy }, long: { t: lt, y: ly }, y2: parAt(d, 2), y10: parAt(d, 10), s2s10: spreadBp(d, 10, 2), s3m10y: spreadBp(d, 10, 0.25), moves, failed };
}
