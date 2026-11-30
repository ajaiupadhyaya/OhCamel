/**
 * Company's model, pure: the company through time. The ratios response carries one row per fiscal period (fiscal
 * years, or rolling twelve-month windows); the measures here are the ones it reports as fractions of revenue or of
 * capital, so they share one percentage axis. Nothing is computed that the response does not carry: a measure's
 * change, high and low are read off its own reported values.
 */
import type { ScopeLine } from "../../instrument";
import type { FramePayload } from "../../lib/types";
import type { DcfOut, Ratios, Scores } from "./types";

export type Basis = "annual" | "ttm";

export interface Measure {
  key: string;
  /** The caps label the Ratios tab uses. */
  label: string;
  /** The short label a line carries at its end. */
  short: string;
  /** The plain name, lower case, for a sentence. */
  name: string;
  /** A value below zero is a loss (a margin, a return); a fall in revenue is not. */
  lossBelowZero: boolean;
}

export const MEASURES: Measure[] = [
  { key: "revenue_growth", label: "REV GROWTH", short: "REV G", name: "revenue growth", lossBelowZero: false },
  { key: "gross_margin", label: "GROSS MGN", short: "GROSS", name: "gross margin", lossBelowZero: true },
  { key: "operating_margin", label: "OPER MGN", short: "OPER", name: "operating margin", lossBelowZero: true },
  { key: "net_margin", label: "NET MGN", short: "NET", name: "net margin", lossBelowZero: true },
  { key: "fcf_margin", label: "FCF MGN", short: "FCF", name: "free-cash-flow margin", lossBelowZero: true },
  { key: "roic", label: "ROIC", short: "ROIC", name: "return on invested capital", lossBelowZero: true },
];

export const isMeasure = (s: string | null | undefined): boolean => s != null && MEASURES.some((m) => m.key === s);

export interface Point {
  /** Index of the period in the frame. */
  i: number;
  period: string;
  v: number;
}

export interface Track extends Measure {
  pts: Point[];
  first: Point;
  latest: Point;
  high: Point;
  low: Point;
  /** Latest less first, in the measure's own units (a fraction); null when only one period reports it. */
  change: number | null;
}

/** The frame the page is reading: rolling twelve-month windows when asked for and present, else fiscal years. */
export function frameOf(d: Ratios | undefined, asked: Basis): { frame: FramePayload; basis: Basis } | null {
  if (!d) return null;
  const ttm = asked === "ttm" && d.ttm.index.length > 0;
  return { frame: ttm ? d.ttm : d.annual, basis: ttm ? "ttm" : "annual" };
}

/** One track per measure the frame reports at least once, in the page's order. */
export function tracks(frame: FramePayload | null | undefined): Track[] {
  if (!frame) return [];
  const out: Track[] = [];
  for (const m of MEASURES) {
    const col = (frame.data[m.key] ?? []) as (number | null)[];
    const pts: Point[] = [];
    col.forEach((v, i) => {
      if (typeof v === "number" && Number.isFinite(v) && frame.index[i] != null) pts.push({ i, period: String(frame.index[i]), v });
    });
    if (!pts.length) continue;
    let high = pts[0];
    let low = pts[0];
    for (const p of pts) {
      if (p.v > high.v) high = p;
      if (p.v < low.v) low = p;
    }
    const first = pts[0];
    const latest = pts[pts.length - 1];
    out.push({ ...m, pts, first, latest, high, low, change: pts.length > 1 ? latest.v - first.v : null });
  }
  return out;
}

/** How many of a track's other periods were higher than its latest, and how many lower. */
export function standing(t: Track): { above: number; below: number; of: number } {
  let above = 0;
  let below = 0;
  for (const p of t.pts) {
    if (p === t.latest) continue;
    if (p.v > t.latest.v) above++;
    else if (p.v < t.latest.v) below++;
  }
  return { above, below, of: t.pts.length };
}

export const direction = (change: number | null | undefined): "rose" | "fell" | "held" | null => (change == null ? null : change > 0 ? "rose" : change < 0 ? "fell" : "held");

/**
 * The tracks whose line carries its label at its last point. Labels sit at the right edge, so two lines that end
 * close together would print over each other: the selection is labelled first, then the page's order, and a line
 * ending within `gap` of the plotted range of an already-labelled one goes without (its name is in the legend).
 */
export function labelled(ts: Track[], sel: string | null, gap = 0.07): Set<string> {
  const drawn = ts.filter((t) => t.pts.length > 1);
  let lo = Infinity;
  let hi = -Infinity;
  for (const t of drawn)
    for (const p of t.pts) {
      if (p.v < lo) lo = p.v;
      if (p.v > hi) hi = p.v;
    }
  const span = hi - lo;
  const out = new Set<string>();
  const ends: number[] = [];
  for (const t of [...drawn].sort((a, b) => Number(b.key === sel) - Number(a.key === sel))) {
    if (span > 0 && ends.some((e) => Math.abs(e - t.latest.v) < gap * span)) continue;
    if (!(span > 0) && ends.length) continue;
    out.add(t.key);
    ends.push(t.latest.v);
  }
  return out;
}

/** The scope's lines: a measure against the period's place in the frame. A measure reported once has no line. */
export function scopeLines(ts: Track[], sel: string | null): ScopeLine[] {
  const named = labelled(ts, sel);
  return ts
    .filter((t) => t.pts.length > 1)
    .map((t) => ({
      id: t.key,
      label: named.has(t.key) ? t.short : undefined,
      pts: t.pts.map((p) => [p.i, p.v] as [number, number]),
      tone: t.lossBelowZero && t.latest.v < 0 ? ("neg" as const) : undefined,
      pick: true,
    }));
}

/** The longest horizon of a CAGR row that has a value: `["5y", 0.08]` → `{ years: 5, value: 0.08 }`. */
export function longestCagr(row: Record<string, number | null> | undefined): { years: number; value: number } | null {
  let best: { years: number; value: number } | null = null;
  for (const [k, v] of Object.entries(row ?? {})) {
    const years = Number.parseInt(k, 10);
    if (v == null || !Number.isFinite(v) || !Number.isFinite(years)) continue;
    if (!best || years > best.years) best = { years, value: v };
  }
  return best;
}

/** What the scores response says that bears on the measures, read defensively: every field may be absent. */
export interface ScoreFacts {
  f: number | null;
  /** How many tests the F-score has. */
  fOf: number;
  /** A Piotroski test by name: 1 passed, 0 failed, null not available. */
  test: (name: string) => 0 | 1 | null;
  /** A Beneish index by name. */
  index: (name: string) => number | null;
  m: number | null;
  mFlag: boolean | null;
  mThreshold: number | null;
  sloan: number | null;
  sloanWords: string | null;
  z2: number | null;
  z2Zone: string | null;
  /** The Z″ term built on operating profit (EBIT over total assets): its coefficient and contribution. */
  z2Ebit: { coefficient: number; contribution: number | null } | null;
}

export function scoreFacts(s: Scores | undefined): ScoreFacts | null {
  if (!s) return null;
  const signals = Array.isArray(s.piotroski?.signals) ? s.piotroski.signals : [];
  const indices = s.beneish?.indices ?? [];
  const x3 = (s.altman_z2?.components ?? []).find((c) => c.name === "X3");
  return {
    f: s.piotroski?.score ?? null,
    fOf: signals.length,
    test: (name) => signals.find((x) => x.name === name)?.value ?? null,
    index: (name) => indices.find((x) => x.name === name)?.value ?? null,
    m: s.beneish?.m ?? null,
    mFlag: s.beneish?.flag ?? null,
    mThreshold: s.beneish?.threshold ?? null,
    sloan: s.sloan?.ratio ?? null,
    sloanWords: s.sloan?.interpretation ?? null,
    z2: s.altman_z2?.z ?? null,
    z2Zone: s.altman_z2?.zone ?? null,
    z2Ebit: x3 ? { coefficient: x3.coefficient, contribution: x3.contribution ?? null } : null,
  };
}

/** One DCF run held in the page's cache: its request body, whether a cell is showing it, and its result. */
export interface DcfEntry {
  body: unknown;
  active: boolean;
  data: DcfOut | undefined;
}

const keyCount = (b: unknown): number => (b && typeof b === "object" ? Object.keys(b).length : 0);

/**
 * The run the DCF tab is showing. While the tab is open it holds the derived run (an empty body) and, with
 * overrides applied, the overridden one: the overridden one is current. With the tab closed its overrides are gone,
 * so the derived run is current if it was ever computed. Null when nothing has been computed: the page never asks.
 */
export function currentDcf(entries: DcfEntry[]): { data: DcfOut; overridden: boolean } | null {
  const have = entries.filter((e): e is DcfEntry & { data: DcfOut } => e.data != null);
  const active = have.filter((e) => e.active).sort((a, b) => keyCount(b.body) - keyCount(a.body));
  const pickOf = active[0] ?? have.find((e) => keyCount(e.body) === 0);
  return pickOf ? { data: pickOf.data, overridden: keyCount(pickOf.body) > 0 } : null;
}
