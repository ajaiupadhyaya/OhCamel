/**
 * Markets' model, pure: every instrument the page has read, by ticker, the 1-year correlations that tie them, and the
 * scope's points and links. Nothing is computed that the response does not carry.
 */
import type { ScopeLink, ScopePoint, Shape } from "../../instrument";
import type { Overview, OverviewRow, PeriodKey } from "./data";

export interface Entry {
  row: OverviewRow;
  /** The overview the row came from: its label, as-of, notes and method are the row's. */
  group: Overview;
}

/** The first good row seen for each ticker, in the order the overviews are given (so list the page's own groups first). */
export function entries(overviews: (Overview | undefined)[]): Map<string, Entry> {
  const out = new Map<string, Entry>();
  for (const o of overviews) {
    if (!o) continue;
    for (const row of o.rows) if (!row.error && !out.has(row.ticker)) out.set(row.ticker, { row, group: o });
  }
  return out;
}

/** Every published 1-year correlation, both ways: `corr.get(a)?.get(b)`. */
export function correlations(overviews: (Overview | undefined)[]): Map<string, Map<string, number>> {
  const out = new Map<string, Map<string, number>>();
  for (const o of overviews) {
    const c = o?.correlation_1y;
    if (!c) continue;
    c.tickers.forEach((a, i) =>
      c.tickers.forEach((b, j) => {
        const v = c.matrix[i]?.[j];
        if (i === j || v == null || !Number.isFinite(v)) return;
        let row = out.get(a);
        if (!row) out.set(a, (row = new Map()));
        if (!row.has(b)) row.set(b, v);
      }),
    );
  }
  return out;
}

/** What `ticker` moved with over the year, strongest first. */
export function peersOf(corr: Map<string, Map<string, number>>, ticker: string): [string, number][] {
  return [...(corr.get(ticker) ?? [])].sort((a, b) => b[1] - a[1]);
}

/** An index level (the VIX) is not a return: it is read in the ledger, never placed on the return axis. */
export const isLevel = (ticker: string): boolean => ticker.startsWith("^");

export interface FieldGroup {
  overview: Overview | undefined;
  shape: Shape;
}

/** The scope: each instrument at (1-month volatility, the period's return), tied by 1-year correlation. */
export function field(groups: FieldGroup[], key: PeriodKey): { points: ScopePoint[]; links: ScopeLink[] } {
  const points: ScopePoint[] = [];
  const seen = new Set<string>();
  for (const g of groups) {
    for (const r of g.overview?.rows ?? []) {
      const y = r[key];
      const x = r.vol_1m_ann;
      if (r.error || isLevel(r.ticker) || seen.has(r.ticker) || y == null || x == null || !(x > 0) || !Number.isFinite(y)) continue;
      seen.add(r.ticker);
      points.push({ id: r.ticker, label: r.ticker, name: `${r.ticker}, ${r.name}`, x, y, shape: g.shape, tone: y < 0 ? "neg" : undefined });
    }
  }
  const links: ScopeLink[] = [];
  const done = new Set<string>();
  for (const [a, row] of correlations(groups.map((g) => g.overview))) {
    for (const [b, v] of row) {
      const id = a < b ? `${a}|${b}` : `${b}|${a}`;
      if (done.has(id) || !seen.has(a) || !seen.has(b)) continue;
      done.add(id);
      links.push({ a, b, v });
    }
  }
  return { points, links };
}

/** 1-based rank of `ticker` among `rows` by `value`, largest first; null when it has no value. */
export function rankOf(rows: OverviewRow[], ticker: string, value: (r: OverviewRow) => number | null | undefined): number | null {
  const ok = rows.filter((r) => !r.error && value(r) != null).sort((a, b) => (value(b) as number) - (value(a) as number));
  const i = ok.findIndex((r) => r.ticker === ticker);
  return i < 0 ? null : i + 1;
}

/** The mean of the off-diagonal correlations of one overview, with the number of pairs. */
export function meanCorrelation(o: Overview | undefined): { mean: number; pairs: number } | null {
  const m = o?.correlation_1y?.matrix;
  if (!m) return null;
  let sum = 0;
  let pairs = 0;
  for (let i = 0; i < m.length; i++)
    for (let j = i + 1; j < m.length; j++) {
      const v = m[i]?.[j];
      if (v == null || !Number.isFinite(v)) continue;
      sum += v;
      pairs++;
    }
  return pairs ? { mean: sum / pairs, pairs } : null;
}
