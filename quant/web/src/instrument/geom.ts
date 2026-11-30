/**
 * The scope's geometry, pure and DOM-free: scales, ticks and label placement. Scope.tsx draws what these return.
 */

export interface Axis {
  label: string;
  fmt: (v: number) => string;
  /** A log scale (positive values only). */
  log?: boolean;
  /** Force the domain; otherwise it is the data's extent, padded. */
  domain?: [number, number];
  /** Keep zero inside the domain and draw its line. */
  zero?: boolean;
  /** The ticks to draw, for an axis whose own values name it (maturities in months); those outside the domain are left out. */
  ticks?: number[];
}

export interface Box {
  l: number;
  r: number;
  t: number;
  b: number;
}

export interface Scale {
  (v: number): number;
  domain: [number, number];
  ticks: number[];
}

const LOG_TICKS = [0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.4, 0.8, 1.6, 3.2, 6.4];
const STEPS = [1, 2, 2.5, 5, 10];

/** A step that puts at most `most` ticks across `span`: 1, 2, 2.5 or 5 times a power of ten. */
export function niceStep(span: number, most: number): number {
  if (!(span > 0) || most < 1) return 1;
  const raw = span / most;
  const mag = 10 ** Math.floor(Math.log10(raw));
  return (STEPS.find((s) => s * mag >= raw) ?? 10) * mag;
}

/** The extent of `values`, ignoring what is not finite; null when nothing is. */
export function extent(values: number[]): [number, number] | null {
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of values) {
    if (!Number.isFinite(v)) continue;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  return lo <= hi ? [lo, hi] : null;
}

/** A scale from data to pixels over `[from, to]` (`to < from` for a y axis), with its ticks. */
export function scale(values: number[], axis: Axis, from: number, to: number, most = 7): Scale {
  const ex = axis.domain ?? extent(axis.log ? values.filter((v) => v > 0) : values) ?? [0, 1];
  let [lo, hi] = ex;
  if (axis.log) {
    // Nothing positive to place: a decade that is at least finite, so the scale never returns NaN.
    if (!(hi > 0)) hi = 1;
    if (!(lo > 0) || lo >= hi) lo = hi / 10;
    if (!axis.domain) {
      lo *= 0.85;
      hi *= 1.15;
    }
    const a = Math.log(lo);
    const b = Math.log(hi);
    const f = ((v: number) => from + ((Math.log(Math.max(v, lo)) - a) / (b - a || 1)) * (to - from)) as Scale;
    f.domain = [lo, hi];
    f.ticks = (axis.ticks ?? LOG_TICKS).filter((t) => t > lo && t < hi);
    return f;
  }
  if (axis.zero) {
    lo = Math.min(lo, 0);
    hi = Math.max(hi, 0);
  }
  if (!axis.domain) {
    const pad = (hi - lo || Math.abs(hi) || 1) * 0.1;
    lo -= pad;
    hi += pad;
  }
  const f = ((v: number) => from + ((v - lo) / (hi - lo || 1)) * (to - from)) as Scale;
  f.domain = [lo, hi];
  const step = niceStep(hi - lo, most);
  const ticks: number[] = [];
  for (let k = Math.ceil(lo / step); k * step <= hi; k++) ticks.push(Math.abs(k * step) < step / 1e6 ? 0 : k * step);
  f.ticks = axis.ticks ? axis.ticks.filter((t) => t >= lo && t <= hi) : ticks;
  return f;
}

export interface Placed {
  x: number;
  y: number;
  anchor: "start" | "end" | "middle";
}

export interface LabelAsk {
  id: string;
  x: number;
  y: number;
  /** Characters in the label, to estimate its width. */
  chars: number;
  /** Lower ranks are placed first; a rank below `must` is placed even when it overlaps. */
  rank: number;
}

const CHAR_W = 6.6;
const LABEL_H = 12;

/**
 * Place each label beside its point without covering a point or another label: right, left, above, below, then the
 * four corners. A label that fits nowhere is left out, unless its rank is below `must` (the selection and its web).
 */
export function placeLabels(asks: LabelAsk[], bounds: { l: number; r: number; t: number; b: number }, must = 2): Map<string, Placed> {
  const taken: [number, number, number, number][] = asks.map((a) => [a.x - 6, a.y - 6, a.x + 6, a.y + 6]);
  const hit = (b: [number, number, number, number]) => taken.some((o) => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]);
  const out = new Map<string, Placed>();
  for (const a of [...asks].sort((p, q) => p.rank - q.rank)) {
    const w = a.chars * CHAR_W + 4;
    const cand: Placed[] = [
      { x: a.x + 9, y: a.y + 4, anchor: "start" },
      { x: a.x - 9, y: a.y + 4, anchor: "end" },
      { x: a.x, y: a.y - 9, anchor: "middle" },
      { x: a.x, y: a.y + 17, anchor: "middle" },
      { x: a.x + 9, y: a.y - 7, anchor: "start" },
      { x: a.x + 9, y: a.y + 14, anchor: "start" },
      { x: a.x - 9, y: a.y - 7, anchor: "end" },
      { x: a.x - 9, y: a.y + 14, anchor: "end" },
    ];
    let put: Placed | null = null;
    for (const c of cand) {
      const x0 = c.anchor === "start" ? c.x : c.anchor === "end" ? c.x - w : c.x - w / 2;
      const b: [number, number, number, number] = [x0, c.y - LABEL_H + 2, x0 + w, c.y + 2];
      if (b[0] < bounds.l || b[2] > bounds.r || b[1] < bounds.t || b[3] > bounds.b || hit(b)) continue;
      taken.push(b);
      put = c;
      break;
    }
    if (!put && a.rank < must) put = cand[0];
    if (put) out.set(a.id, put);
  }
  return out;
}

/** The ids tied to `sel` by a link, with the link's value; empty when nothing is selected. */
export function webOf(links: { a: string; b: string; v: number }[], sel: string | null): Map<string, number> {
  const web = new Map<string, number>();
  if (sel == null) return web;
  for (const l of links) {
    if (l.a === sel) web.set(l.b, l.v);
    else if (l.b === sel) web.set(l.a, l.v);
  }
  return web;
}
