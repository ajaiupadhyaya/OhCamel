/**
 * The Optimizer's model, pure: the candidate portfolios the responses carry (the chosen optimum, the current
 * holdings, the frontier's tangency and minimum-variance points, every other method), the assets, and the scope's
 * points, links and lines. Nothing is placed that a response does not carry: a candidate without an expected return
 * or a volatility has no point, and a link is a published weight.
 */
import type { ScopeLine, ScopeLink, ScopePoint } from "../../instrument";
import { METHOD_CODE } from "./info";
import type { FrontierOut, MethodName, OptimizeOut } from "./types";

export type CandidateKind = "chosen" | "current" | "tangency" | "gmv" | "method";

export interface Candidate {
  /** The selection id: `pf.chosen`, `pf.current`, `pf.tangency`, `pf.gmv`, `pf.<method>`. */
  id: string;
  kind: CandidateKind;
  /** The caps code the ledger uses for it: `CHOSEN · HRP`, `MAX SR`. */
  code: string;
  /** The label on the figure. */
  label: string;
  /** The method's own label from the response, when the candidate is a method's solution. */
  title?: string;
  method?: MethodName;
  ret: number | null;
  vol: number | null;
  sharpe: number | null;
  weights: Record<string, number> | null;
  /** The optimiser's error for this method, verbatim. */
  error?: string;
}

export interface Asset {
  ticker: string;
  ret: number | null;
  vol: number | null;
  sharpe: number | null;
  historical: number | null;
}

/** A weight below this is not a holding (the page's own cut, as in "Weights along frontier"). */
export const HELD = 0.0005;

const PREFIX = "pf.";
export const candidateId = (key: string): string => `${PREFIX}${key}`;
export const isCandidateId = (id: string | null | undefined): boolean => !!id && id.startsWith(PREFIX);

const num = (v: number | null | undefined): number | null => (v != null && Number.isFinite(v) ? v : null);

export interface Sources {
  opt?: OptimizeOut;
  frontier?: FrontierOut;
  /** The current holdings evaluated under the same estimates (POST /portfolio/optimize with every weight pinned). */
  current?: OptimizeOut;
}

/** Every candidate portfolio the responses carry, most important first (the figure labels greedily in this order). */
export function candidates({ opt, frontier, current }: Sources): Candidate[] {
  const out: Candidate[] = [];
  if (opt) {
    const r = opt.result;
    const code = METHOD_CODE[r.method] ?? String(r.method).toUpperCase();
    out.push({ id: candidateId("chosen"), kind: "chosen", code: `CHOSEN · ${code}`, label: `CHOSEN · ${code}`, title: opt.method?.label, method: r.method, ret: num(r.expected_return), vol: num(r.volatility), sharpe: num(r.sharpe), weights: r.weights ?? null });
  }
  if (current) {
    const r = current.result;
    out.push({ id: candidateId("current"), kind: "current", code: "CURRENT", label: "CURRENT", ret: num(r.expected_return), vol: num(r.volatility), sharpe: num(r.sharpe), weights: r.weights ?? null });
  }
  if (frontier) {
    const t = frontier.tangency;
    if (t) out.push({ id: candidateId("tangency"), kind: "tangency", code: "TANGENCY", label: "TAN", ret: num(t.ret), vol: num(t.vol), sharpe: num(t.sharpe), weights: t.weights ?? null });
    const g = frontier.gmv;
    if (g) {
      const rf = num(frontier.risk_free?.annual);
      const gr = num(g.ret);
      const gv = num(g.vol);
      // The response carries the GMV's Sharpe only sometimes; otherwise it is its excess return over its volatility.
      const sharpe = num(g.sharpe) ?? (rf != null && gr != null && gv != null && gv > 0 ? (gr - rf) / gv : null);
      out.push({ id: candidateId("gmv"), kind: "gmv", code: "GLOBAL MIN VAR", label: "GMV", ret: gr, vol: gv, sharpe, weights: g.weights ?? null });
    }
    for (const o of frontier.overlay ?? []) {
      const code = METHOD_CODE[o.method] ?? String(o.method).toUpperCase();
      out.push({ id: candidateId(o.method), kind: "method", code, label: code, title: o.label, method: o.method, ret: num(o.ret), vol: num(o.vol), sharpe: num(o.sharpe), weights: o.weights ?? null, error: o.error });
    }
  }
  return out;
}

/** The universe's assets with their own risk and return: the frontier's when it has them, else the optimiser's. */
export function assets({ opt, frontier }: Sources): Asset[] {
  const own = new Map((opt?.assets ?? []).map((a) => [a.ticker, a]));
  if (frontier?.assets?.length)
    return frontier.assets.map((a) => {
      const o = own.get(a.ticker);
      return { ticker: a.ticker, ret: num(a.ret), vol: num(a.vol), sharpe: num(o?.sharpe), historical: num(o?.historical_mean) };
    });
  return [...own.values()].map((a) => ({ ticker: a.ticker, ret: num(a.expected_return), vol: num(a.volatility), sharpe: num(a.sharpe), historical: num(a.historical_mean) }));
}

const SHAPE = { chosen: "square", current: "diamond", tangency: "tri", gmv: "tri", method: "circle" } as const;

export interface Field {
  points: ScopePoint[];
  links: ScopeLink[];
  lines: ScopeLine[];
}

/**
 * The scope: volatility against expected return. The frontier and the capital market line are lines; each candidate
 * and each asset with both figures is a point; a link ties a candidate to an asset it holds, valued at the weight.
 */
export function field(cands: Candidate[], as: Asset[], frontier?: FrontierOut): Field {
  const points: ScopePoint[] = [];
  const placed = new Set<string>();
  for (const c of cands) {
    if (c.ret == null || c.vol == null) continue;
    placed.add(c.id);
    points.push({ id: c.id, label: c.label, name: `${c.code}, portfolio`, x: c.vol, y: c.ret, shape: SHAPE[c.kind] });
  }
  for (const a of as) {
    if (a.ret == null || a.vol == null) continue;
    placed.add(a.ticker);
    points.push({ id: a.ticker, label: a.ticker, name: `${a.ticker}, asset`, x: a.vol, y: a.ret, shape: "circle", tone: "dim" });
  }
  const links: ScopeLink[] = [];
  for (const c of cands) {
    if (!placed.has(c.id) || !c.weights) continue;
    for (const [t, w] of Object.entries(c.weights)) if (placed.has(t) && Number.isFinite(w) && Math.abs(w) >= HELD) links.push({ a: c.id, b: t, v: w });
  }
  const lines: ScopeLine[] = [];
  const fr = (frontier?.frontier ?? []).filter((p) => num(p.vol) != null && num(p.ret) != null).map((p) => [p.vol, p.ret] as [number, number]);
  if (fr.length > 1) lines.push({ id: "frontier", label: "FRONTIER", pts: fr });
  const cml = (frontier?.tangency ? (frontier.cml ?? []) : []).filter((p) => num(p.vol) != null && num(p.ret) != null).map((p) => [p.vol, p.ret] as [number, number]);
  if (cml.length > 1) lines.push({ id: "cml", label: "CML", pts: cml, tone: "dim", dashed: true });
  return { points, links, lines };
}

/** The holdings of a weight vector, largest absolute weight first. */
export function holdings(w: Record<string, number> | null | undefined): [string, number][] {
  return Object.entries(w ?? {})
    .filter(([, v]) => Number.isFinite(v) && Math.abs(v) >= HELD)
    .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
}

export interface Move {
  ticker: string;
  from: number;
  to: number;
  diff: number;
}

/** From `base` to `to`: the single weight that changes most, and the one-way turnover; null when either is missing or nothing moves. */
export function biggestMove(to: Record<string, number> | null | undefined, base: Record<string, number> | null | undefined): { move: Move; turnover: number } | null {
  if (!to || !base) return null;
  let best: Move | null = null;
  let sum = 0;
  for (const t of new Set([...Object.keys(to), ...Object.keys(base)])) {
    const a = num(base[t]) ?? 0;
    const b = num(to[t]) ?? 0;
    const diff = b - a;
    sum += Math.abs(diff);
    if (!best || Math.abs(diff) > Math.abs(best.diff)) best = { ticker: t, from: a, to: b, diff };
  }
  return best && Math.abs(best.diff) >= HELD ? { move: best, turnover: sum / 2 } : null;
}

/** The candidate with the highest Sharpe; null when none has one. */
export function bestSharpe(cands: Candidate[]): Candidate | null {
  let best: Candidate | null = null;
  for (const c of cands) if (c.sharpe != null && (best == null || c.sharpe > (best.sharpe as number))) best = c;
  return best;
}

/** 1-based rank of `id` among the candidates that have `key`, with how many do; `low` ranks the smallest first. */
export function rankOf(cands: Candidate[], id: string, key: "sharpe" | "vol" | "ret", low = false): { rank: number; of: number } | null {
  const ok = cands.filter((c) => c[key] != null).sort((a, b) => (low ? (a[key] as number) - (b[key] as number) : (b[key] as number) - (a[key] as number)));
  const i = ok.findIndex((c) => c.id === id);
  return i < 0 ? null : { rank: i + 1, of: ok.length };
}

/** The candidates that hold `ticker`, largest weight first. */
export function holders(cands: Candidate[], ticker: string): [Candidate, number][] {
  return cands
    .flatMap((c) => {
      const w = c.weights?.[ticker];
      return w != null && Number.isFinite(w) && Math.abs(w) >= HELD ? [[c, w] as [Candidate, number]] : [];
    })
    .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
}

export interface Limits {
  min: number | null;
  max: number | null;
  /** Assets with their own bounds. */
  bounded: string[];
  gross: number | null;
  turnover: number | null;
}

/** The constraints the response says were in force (`method.constraints`); null when it carries none. */
export function limits(c: Record<string, unknown> | null | undefined): Limits | null {
  if (!c || typeof c !== "object") return null;
  const n = (k: string) => (typeof c[k] === "number" && Number.isFinite(c[k] as number) ? (c[k] as number) : null);
  const b = c.bounds;
  return { min: n("min_weight"), max: n("max_weight"), bounded: b && typeof b === "object" ? Object.keys(b as object) : [], gross: n("max_gross"), turnover: n("max_turnover") };
}

/** The tickers the selection lights in an asset table: itself when it is an asset, its holdings when it is a candidate. */
export function litTickers(sel: string | null, cands: Candidate[]): Set<string> {
  if (sel == null) return new Set();
  if (!isCandidateId(sel)) return new Set([sel]);
  return new Set(holdings(cands.find((c) => c.id === sel)?.weights).map(([t]) => t));
}

/** The method rows the selection lights in a table of methods: the selected method, or the chosen portfolio's. */
export function litMethod(sel: string | null, cands: Candidate[]): MethodName | null {
  if (!isCandidateId(sel)) return null;
  return cands.find((c) => c.id === sel)?.method ?? null;
}
