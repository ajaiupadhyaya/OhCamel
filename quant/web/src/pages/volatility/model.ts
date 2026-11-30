/**
 * Volatility's model, pure and DOM-free: what the band's figure draws and what its reading says.
 *
 *  - With a live chain the figure is the smiles: one line per listed expiry, the fitted implied volatility
 *    (GET /api/options/surface/{t} `smiles[].curve`) against strike as a share of spot, with spot as a rule.
 *  - Without one (offline, or no options listed) it is the realized cone the page already holds
 *    (GET /api/options/realized/{t} `cone`): the percentile bands and today's reading by horizon.
 *
 * A selection is an expiry's slice id (`2026-12-18`) or a cone horizon (`h:21`). Nothing is computed that the
 * responses do not carry; a value that is missing is null and its sentence is dropped by the reading.
 */
import type { ScopeLine, ScopeLink, ScopeMark } from "../../instrument";
import type { ConeRow, Realized, SliceSummary, SmileSlice, Surface, TermRow } from "./types";

const fin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

// ------------------------------------------------------------------ selection ids
const H = "h:";
export const horizonId = (horizon: number): string => `${H}${horizon}`;
/** The horizon a selection names, or null when it names something else. */
export function horizonOf(sel: string | null | undefined): number | null {
  if (!sel?.startsWith(H)) return null;
  const n = Number(sel.slice(H.length));
  return fin(n) && n > 0 ? n : null;
}

export const SPOT = "spot";
export const FORWARD = "fwd";
export const REALIZED = "rv";

// ------------------------------------------------------------------ the smiles
/** More lines than this and only the nearest and the farthest expiry carry a label when nothing is selected. */
const LABEL_ALL = 8;

const days = (dte: number): string => `${Math.round(dte)}D`;

/** One line per expiry with a fit: strike / spot against the fitted implied vol. A fit that fails the butterfly check is toned as a failed gate. */
export function smileLines(s: Surface | undefined): ScopeLine[] {
  if (!s || !(s.iv_spot > 0)) return [];
  const fwd = new Map(s.term_structure.map((r) => [r.slice, r.forward]));
  const ok = s.smiles.filter((m) => fin(fwd.get(m.slice)) && (fwd.get(m.slice) as number) > 0);
  const out: ScopeLine[] = [];
  ok.forEach((m, i) => {
    const F = fwd.get(m.slice) as number;
    const pts: [number, number][] = [];
    m.curve.k.forEach((k, j) => {
      const iv = m.curve.iv[j];
      if (fin(k) && fin(iv)) pts.push([(F * Math.exp(k)) / s.iv_spot, iv]);
    });
    if (pts.length < 2) return;
    const labelled = ok.length <= LABEL_ALL || i === 0 || i === ok.length - 1;
    out.push({ id: m.slice, label: labelled ? days(m.dte) : undefined, pts, pick: true, tone: m.fit.butterfly.arbitrage_free === false ? "neg" : undefined });
  });
  return out;
}

/** The rules on the smiles: spot, the realized vol the page holds, and the selected expiry's forward. */
export function smileMarks(s: Surface | undefined, sel: string | null, realized: { vol: number; window: number } | null, fmt: (v: number) => string): ScopeMark[] {
  if (!s || !(s.iv_spot > 0)) return [];
  const marks: ScopeMark[] = [{ id: SPOT, label: `spot ${fmt(s.iv_spot)}`, x: 1 }];
  const row = sel ? s.term_structure.find((r) => r.slice === sel) : undefined;
  if (row && fin(row.forward) && row.forward > 0) marks.push({ id: FORWARD, label: `forward ${fmt(row.forward)}`, x: row.forward / s.iv_spot, tone: "dim" });
  if (realized && fin(realized.vol)) marks.push({ id: REALIZED, label: `realized ${realized.window}D`, y: realized.vol, tone: "dim" });
  return marks;
}

/**
 * What stays lit with a selection. The scope dims every mark that is not the selection or tied to it; these ties
 * keep the rules an expiry is read against (spot, its forward, realized vol) and, for a horizon, the cone's
 * bands. They join no two points, so nothing is drawn for them.
 */
export function ties(sel: string | null, ids: string[]): ScopeLink[] {
  return sel == null ? [] : ids.filter((id) => id !== sel).map((b) => ({ a: sel, b, v: 1 }));
}

// ------------------------------------------------------------------ the cone (no live chain)
const BANDS: [keyof ConeRow, string][] = [
  ["p90", "P90"],
  ["p75", "P75"],
  ["p50", "median"],
  ["p25", "P25"],
  ["p10", "P10"],
];
export const CONE_IDS = [...BANDS.map(([k]) => k as string), "current"];

/** The cone as lines over the horizon (trading sessions): the bands quiet, today in ink. */
export function coneLines(cone: ConeRow[] | undefined): ScopeLine[] {
  const rows = (cone ?? []).filter((c) => fin(c.horizon));
  const line = (k: keyof ConeRow): [number, number][] => rows.filter((c) => fin(c[k])).map((c) => [c.horizon, c[k] as number]);
  const out: ScopeLine[] = BANDS.map(([k, label]) => ({ id: k as string, label, pts: line(k), tone: "dim" as const, dashed: k === "p50" }));
  out.push({ id: "current", label: "today", pts: line("current") });
  return out.filter((l) => l.pts.length >= 2);
}

/** Each horizon of the cone as a rule that can be picked. */
export function coneMarks(cone: ConeRow[] | undefined): ScopeMark[] {
  return (cone ?? []).filter((c) => fin(c.horizon)).map((c) => ({ id: horizonId(c.horizon), label: days(c.horizon), x: c.horizon, tone: "dim" as const, pick: true }));
}

// ------------------------------------------------------------------ the reading
export interface Shape {
  first: TermRow;
  last: TermRow;
  dir: "rising" | "falling" | "flat";
}

/** The at-the-money term structure's shape, from the nearest and the farthest expiry that carry an ATM vol. */
export function termShape(rows: TermRow[] | undefined): Shape | null {
  const ok = (rows ?? []).filter((r) => fin(r.atm_iv) && fin(r.dte)).sort((a, b) => a.dte - b.dte);
  if (ok.length < 2) return null;
  const first = ok[0];
  const last = ok[ok.length - 1];
  const d = (last.atm_iv as number) - (first.atm_iv as number);
  return { first, last, dir: d > 0 ? "rising" : d < 0 ? "falling" : "flat" };
}

/** Listed and usable contracts across every expiry. */
export function contractCounts(expiries: SliceSummary[] | undefined): { listed: number; valid: number; expiries: number } {
  let listed = 0;
  let valid = 0;
  for (const e of expiries ?? []) {
    if (fin(e.n_contracts)) listed += e.n_contracts;
    if (fin(e.n_valid)) valid += e.n_valid;
  }
  return { listed, valid, expiries: expiries?.length ?? 0 };
}

export interface ExpiryRead {
  slice: string;
  row: TermRow;
  summary: SliceSummary | undefined;
  smile: SmileSlice | undefined;
  /** 1-based rank of its ATM vol among the expiries that have one, highest first; null without an ATM vol. */
  rank: number | null;
  ranked: number;
  /** The expiries on either side of it in time. */
  nearer: TermRow | undefined;
  farther: TermRow | undefined;
  /** The fetch error the surface reports for this slice, if any. */
  error: string | undefined;
}

/** Everything the reading says about one expiry, or null when the surface does not list it. */
export function expiryRead(s: Surface | undefined, slice: string | null | undefined): ExpiryRead | null {
  if (!s || !slice) return null;
  const byTime = [...s.term_structure].sort((a, b) => a.dte - b.dte);
  const i = byTime.findIndex((r) => r.slice === slice);
  if (i < 0) return null;
  const row = byTime[i];
  const withAtm = s.term_structure.filter((r) => fin(r.atm_iv)).sort((a, b) => (b.atm_iv as number) - (a.atm_iv as number));
  const at = withAtm.findIndex((r) => r.slice === slice);
  return {
    slice,
    row,
    summary: s.expiries.find((e) => e.slice === slice),
    smile: s.smiles.find((m) => m.slice === slice),
    rank: at < 0 ? null : at + 1,
    ranked: withAtm.length,
    nearer: byTime[i - 1],
    farther: byTime[i + 1],
    error: s.errors?.[slice],
  };
}

/** The realized vol the page's own controls point at: the response's window and estimator. */
export function realizedNow(r: Realized | undefined): { vol: number; window: number; estimator: Realized["estimator"] } | null {
  if (!r) return null;
  const vol = r.current?.[String(r.window)]?.[r.estimator];
  return fin(vol) ? { vol, window: r.window, estimator: r.estimator } : null;
}

/** The cone's row for a horizon. */
export function coneRow(r: Realized | undefined, horizon: number | null): ConeRow | null {
  if (!r || horizon == null) return null;
  return r.cone.find((c) => c.horizon === horizon) ?? null;
}

/** A response's notes as a list. */
export const notesOf = (e: { notes?: string[] | string } | undefined): string[] => (Array.isArray(e?.notes) ? e.notes : e?.notes ? [e.notes] : []);
