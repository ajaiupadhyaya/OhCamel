/**
 * Ticker's model, pure: the daily returns of the window on screen, their distribution as bins, and the three days
 * the scope rules off (the last session, the worst and the best). Every figure is a transform of the adjusted
 * closes the history response carries; nothing is drawn that is not one of them.
 */
import type { ScopeBar, ScopeMark } from "../../instrument";
import { fmtSignedPct } from "../../lib/format";

export interface Day {
  date: string;
  /** The session's simple return against the prior close. */
  r: number;
  /** The adjusted close that day. */
  level: number;
}

export interface Bin {
  x0: number;
  x1: number;
  n: number;
}

export const DAY_KEYS = ["last", "worst", "best"] as const;
export type DayKey = (typeof DAY_KEYS)[number];
export const isDayKey = (s: string | null | undefined): s is DayKey => s != null && (DAY_KEYS as readonly string[]).includes(s);

export const DAY_WORD: Record<DayKey, string> = { last: "LAST", worst: "WORST", best: "BEST" };

export interface Tape {
  days: Day[];
  bins: Bin[];
  last: Day | null;
  worst: Day | null;
  best: Day | null;
  up: number;
  down: number;
  /** The standard deviation of the daily returns (not annualised); null with fewer than two. */
  sd: number | null;
}

const finite = (v: number | null | undefined): v is number => typeof v === "number" && Number.isFinite(v);

/** Each session's return with its date, where both that close and the one before it exist. */
export function dailyReturns(dates: string[], levels: (number | null)[]): Day[] {
  const out: Day[] = [];
  for (let i = 1; i < levels.length; i++) {
    const v = levels[i];
    const p = levels[i - 1];
    if (!finite(v) || !finite(p) || p === 0 || dates[i] == null) continue;
    out.push({ date: dates[i], r: v / p - 1, level: v });
  }
  return out;
}

const STEPS = [1, 2, 2.5, 5, 10];

/**
 * Equal-width bins whose edges are multiples of one step, so zero is always an edge and no bin mixes gains with
 * losses. The step is the smallest of 1, 2, 2.5 or 5 times a power of ten that needs at most `most` bins.
 */
export function binReturns(days: Day[], most = 36): Bin[] {
  if (!days.length) return [];
  let lo = Infinity;
  let hi = -Infinity;
  for (const d of days) {
    if (d.r < lo) lo = d.r;
    if (d.r > hi) hi = d.r;
  }
  const span = hi - lo;
  if (!(span > 0)) {
    const w = Math.abs(lo) || 1;
    return [lo < 0 ? { x0: -w, x1: 0, n: days.length } : { x0: 0, x1: w, n: days.length }];
  }
  const raw = span / Math.max(1, Math.min(most, Math.ceil(Math.sqrt(days.length)) * 2));
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = (STEPS.find((s) => s * mag >= raw) ?? 10) * mag;
  const k0 = Math.floor(lo / step);
  const k1 = Math.max(k0 + 1, Math.ceil(hi / step));
  const bins: Bin[] = [];
  for (let k = k0; k < k1; k++) bins.push({ x0: k * step, x1: (k + 1) * step, n: 0 });
  for (const d of days) bins[binIndex(bins, d.r)].n++;
  return bins;
}

/** The bin that holds `r`: an edge belongs to the bin above it, the top edge to the last bin. */
export function binIndex(bins: Bin[], r: number): number {
  if (!bins.length) return -1;
  const step = bins[0].x1 - bins[0].x0;
  const i = Math.floor((r - bins[0].x0) / step + 1e-9);
  return Math.max(0, Math.min(bins.length - 1, i));
}

export function tape(dates: string[], levels: (number | null)[]): Tape {
  const days = dailyReturns(dates, levels);
  let worst: Day | null = null;
  let best: Day | null = null;
  let up = 0;
  let down = 0;
  let sum = 0;
  for (const d of days) {
    if (!worst || d.r < worst.r) worst = d;
    if (!best || d.r > best.r) best = d;
    if (d.r > 0) up++;
    else if (d.r < 0) down++;
    sum += d.r;
  }
  let sd: number | null = null;
  if (days.length > 1) {
    const m = sum / days.length;
    sd = Math.sqrt(days.reduce((a, d) => a + (d.r - m) ** 2, 0) / (days.length - 1));
  }
  return { days, bins: binReturns(days), last: days[days.length - 1] ?? null, worst, best, up, down, sd };
}

export const dayOf = (t: Tape | null | undefined, key: DayKey): Day | null => t?.[key] ?? null;

/** How many of the window's sessions had a lower return than `d`, and how many a higher one. */
export function standing(t: Tape, d: Day): { below: number; above: number; of: number } {
  let below = 0;
  let above = 0;
  for (const x of t.days) {
    if (x.r < d.r) below++;
    else if (x.r > d.r) above++;
  }
  return { below, above, of: t.days.length };
}

/**
 * The scope: one bar per bin (sessions counted), a rule at each of the three days. With a day selected, the bin
 * that holds it carries the day's id, so it lights with its rule. When the last session is itself the worst or the
 * best, that rule is folded into the last one instead of being drawn twice at one place.
 */
export function scopeOf(t: Tape | null | undefined, sel: string | null): { bars: ScopeBar[]; marks: ScopeMark[] } {
  if (!t || !t.days.length) return { bars: [], marks: [] };
  const picked = isDayKey(sel) ? dayOf(t, sel) : null;
  const lit = picked ? binIndex(t.bins, picked.r) : -1;
  const bars: ScopeBar[] = t.bins.map((b, i) => ({ id: i === lit && sel ? sel : undefined, x0: b.x0, x1: b.x1, y: b.n, tone: b.x1 <= 0 ? "neg" : undefined }));
  const marks: ScopeMark[] = [];
  const same = (a: Day | null, b: Day | null) => !!a && !!b && a.date === b.date;
  for (const key of DAY_KEYS) {
    const d = dayOf(t, key);
    if (!d) continue;
    if (key !== "last" && same(d, t.last)) continue;
    const also = key === "last" && t.days.length > 1 ? (same(t.last, t.worst) ? " · WORST" : same(t.last, t.best) ? " · BEST" : "") : "";
    marks.push({ id: key, label: `${DAY_WORD[key]}${also} ${fmtSignedPct(d.r, 2)}`, x: d.r, tone: d.r < 0 ? "neg" : undefined, pick: true });
  }
  return { bars, marks };
}
