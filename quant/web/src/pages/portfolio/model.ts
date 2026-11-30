/**
 * Portfolio's model, pure: the holdings as the risk decomposition returns them (POST /risk/decomposition), the
 * correlations that tie them, and the scope's points, links and reference line. Nothing is computed that the
 * response does not carry: a point is a row of `positions`, a link is a cell of `correlation`.
 */
import type { ScopeLine, ScopeLink, ScopePoint } from "../../instrument";
import type { Envelope, FramePayload } from "../../lib/types";
import type { DecompPosition, DecompositionOut } from "./types";

/** A correlation at or above this ties two holdings: the scope's loom and the ledger's "peer" light. */
export const PEER = 0.6;
/** The id of the reference line where a holding's share of risk equals its weight. */
export const DIAGONAL = "risk=weight";

export type Corr = Map<string, Map<string, number>>;

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Every published correlation between two different holdings, both ways: `corr.get(a)?.get(b)`. */
export function correlationsOf(frame: FramePayload | null | undefined): Corr {
  const out: Corr = new Map();
  if (!frame) return out;
  frame.index.forEach((rowId, i) => {
    const a = String(rowId);
    for (const b of frame.columns) {
      const v = frame.data[b]?.[i];
      if (a === b || !finite(v)) continue;
      let row = out.get(a);
      if (!row) out.set(a, (row = new Map()));
      row.set(b, v);
    }
  });
  return out;
}

/** What `ticker` moved with, strongest first. */
export function peersOf(corr: Corr, ticker: string): [string, number][] {
  return [...(corr.get(ticker) ?? [])].sort((a, b) => b[1] - a[1]);
}

/** The holdings tied to `ticker` by a correlation at or above PEER. */
export function tiedTo(corr: Corr, ticker: string | null): Set<string> {
  return new Set(ticker ? peersOf(corr, ticker).filter(([, v]) => v >= PEER).map(([t]) => t) : []);
}

/** The positions that can be placed: a finite weight and a finite share of risk. */
export function placed(d: DecompositionOut | null | undefined): DecompPosition[] {
  return (d?.positions ?? []).filter((p) => finite(p.weight) && finite(p.pct_var));
}

export interface Field {
  points: ScopePoint[];
  links: ScopeLink[];
  lines: ScopeLine[];
}

/**
 * The scope: each holding at (its weight, its share of the portfolio's VaR), tied by correlation, with the line
 * where the two are equal. Above the line a holding carries more risk than its weight. A short is a diamond.
 */
export function field(d: DecompositionOut | null | undefined): Field {
  const rows = placed(d);
  const points: ScopePoint[] = rows.map((p) => ({ id: p.ticker, label: p.ticker, name: `${p.ticker}, ${p.weight < 0 ? "short" : "long"} holding`, x: p.weight, y: p.pct_var, shape: p.weight < 0 ? "diamond" : "circle" }));
  const seen = new Set(rows.map((p) => p.ticker));
  const links: ScopeLink[] = [];
  const done = new Set<string>();
  for (const [a, row] of correlationsOf(d?.correlation)) {
    for (const [b, v] of row) {
      const id = a < b ? `${a}|${b}` : `${b}|${a}`;
      if (done.has(id) || !seen.has(a) || !seen.has(b)) continue;
      done.add(id);
      links.push({ a, b, v });
    }
  }
  const all = rows.flatMap((p) => [p.weight, p.pct_var]);
  const lo = Math.min(0, ...all);
  const hi = Math.max(0, ...all);
  const lines: ScopeLine[] = rows.length && hi > lo ? [{ id: DIAGONAL, label: "risk = weight", dashed: true, tone: "dim", pts: [[lo, lo], [hi, hi]] }] : [];
  return { points, links, lines };
}

export interface BookShape {
  n: number;
  longs: number;
  shorts: number;
  /** Sum of absolute weights. */
  gross: number;
  net: number;
  /** The holding with the largest absolute weight. */
  largest: DecompPosition | null;
  /** The holding with the largest share of risk. */
  riskiest: DecompPosition | null;
  /** 1 / sum of squared weight shares of gross: the number of equal positions as concentrated as this book. */
  effective: number | null;
  /** How many holdings carry a larger share of risk than their weight. */
  over: number;
  /** Half the summed |risk share − weight|: the risk that would have to move for shares to equal weights. */
  toMove: number;
}

/** The book in a few numbers, from the decomposition's positions; null when it has none. */
export function shape(d: DecompositionOut | null | undefined): BookShape | null {
  const rows = placed(d);
  if (!rows.length) return null;
  const gross = rows.reduce((a, p) => a + Math.abs(p.weight), 0);
  const hhi = gross > 0 ? rows.reduce((a, p) => a + (Math.abs(p.weight) / gross) ** 2, 0) : 0;
  return {
    n: rows.length,
    longs: rows.filter((p) => p.weight > 0).length,
    shorts: rows.filter((p) => p.weight < 0).length,
    gross,
    net: rows.reduce((a, p) => a + p.weight, 0),
    largest: rows.reduce<DecompPosition | null>((a, p) => (a == null || Math.abs(p.weight) > Math.abs(a.weight) ? p : a), null),
    riskiest: rows.reduce<DecompPosition | null>((a, p) => (a == null || p.pct_var > a.pct_var ? p : a), null),
    effective: hhi > 0 ? 1 / hhi : null,
    over: rows.filter((p) => p.pct_var > p.weight).length,
    toMove: rows.reduce((a, p) => a + Math.abs(p.pct_var - p.weight), 0) / 2,
  };
}

/** 1-based rank of `ticker` among `rows` by `value`, largest first; null when it is absent or has no value. */
export function rankOf(rows: DecompPosition[], ticker: string, value: (p: DecompPosition) => number | null | undefined): number | null {
  const ok = rows.filter((p) => finite(value(p))).sort((a, b) => (value(b) as number) - (value(a) as number));
  const i = ok.findIndex((p) => p.ticker === ticker);
  return i < 0 ? null : i + 1;
}

/** The mean of the correlations between different holdings, with the number of pairs. */
export function meanCorrelation(corr: Corr): { mean: number; pairs: number } | null {
  let sum = 0;
  let pairs = 0;
  for (const [a, row] of corr)
    for (const [b, v] of row) {
      if (a >= b) continue;
      sum += v;
      pairs++;
    }
  return pairs ? { mean: sum / pairs, pairs } : null;
}

/** A response's notes as a list, whichever way it sent them. */
export function notesOf(e: Envelope | null | undefined): string[] {
  const n = e?.notes;
  return Array.isArray(n) ? n : n ? [n] : [];
}
