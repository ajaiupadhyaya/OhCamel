/**
 * Risk's model, pure and DOM-free: what the scope draws and what the reading says, computed from the responses the
 * page already holds (POST /risk/summary, POST /risk/backtest, the risk.mc_atlas artifact). Nothing is computed that
 * the responses do not carry: a bar is a histogram bin, a rule is a model's estimate, a point is a book.
 */
import type { ScopePoint } from "../../instrument";
import type { BacktestOut, Estimate, RiskSummaryOut, Scorecard } from "../portfolio/types";
import type { AtlasBook } from "./atlas";

const same = (a: number, b: number) => Math.abs(a - b) < 1e-9;
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

// ------------------------------------------------------------------- the selection's ids

/** A model is selected by its key (`gjr_garch`); a reference book by `book:core`, so the two never collide. */
const BOOK = "book:";
export const bookId = (book: string): string => `${BOOK}${book}`;
export const bookOf = (sel: string | null | undefined): string | null => (sel && sel.startsWith(BOOK) && sel.length > BOOK.length ? sel.slice(BOOK.length) : null);

// ------------------------------------------------------------------- the models

/** An estimate the model could not stand behind: no VaR, or outside its valid domain. */
export function isInvalid(e: Estimate | undefined): boolean {
  return !!e && (e.var == null || (e.params as { valid_domain?: boolean } | undefined)?.valid_domain === false);
}

export interface ModelAt {
  model: string;
  var: number;
  es: number | null;
  varUsd: number | null;
  esUsd: number | null;
  estimate: Estimate;
}

/** The models that returned a usable VaR at `alpha`, the largest loss first, and the keys of those that did not. */
export function modelsAt(d: RiskSummaryOut | undefined, alpha: number): { valid: ModelAt[]; invalid: string[] } {
  const at = (d?.estimates ?? []).filter((e) => same(e.alpha, alpha));
  const valid = at
    .filter((e) => !isInvalid(e) && finite(e.var))
    .map((e) => ({ model: e.model, var: e.var as number, es: finite(e.es) ? e.es : null, varUsd: finite(e.var_usd) ? e.var_usd : null, esUsd: finite(e.es_usd) ? e.es_usd : null, estimate: e }))
    .sort((a, b) => b.var - a.var);
  return { valid, invalid: at.filter((e) => isInvalid(e) || !finite(e.var)).map((e) => e.model) };
}

/** The estimate of `model` at `alpha`, usable or not; undefined when the response has none. */
export function estimateOf(d: RiskSummaryOut | undefined, alpha: number, model: string): Estimate | undefined {
  return d?.estimates.find((e) => e.model === model && same(e.alpha, alpha));
}

export interface Standing {
  /** 1-based, the largest VaR first; null when the model has no usable VaR at this level. */
  rank: number | null;
  n: number;
  hi: ModelAt;
  lo: ModelAt;
  /** The largest VaR over the smallest; null when the smallest is not positive. */
  spread: number | null;
}

/** Where `model` sits among the usable models; null when fewer than one returned a value. */
export function standing(valid: ModelAt[], model?: string | null): Standing | null {
  if (!valid.length) return null;
  const hi = valid[0];
  const lo = valid[valid.length - 1];
  const i = model == null ? -1 : valid.findIndex((m) => m.model === model);
  return { rank: i < 0 ? null : i + 1, n: valid.length, hi, lo, spread: lo.var > 0 ? hi.var / lo.var : null };
}

/** Mean VaR of the models `conditional` says follow recent volatility over the mean of the rest, minus one. */
export function conditionalGap(valid: ModelAt[], conditional: (e: Estimate) => boolean): number | null {
  const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const c = mean(valid.filter((m) => conditional(m.estimate)).map((m) => m.var));
  const u = mean(valid.filter((m) => !conditional(m.estimate)).map((m) => m.var));
  return c != null && u != null && u > 0 ? c / u - 1 : null;
}

// ------------------------------------------------------------------- the loss figure

export interface LossBar {
  /** The bin's edges, as daily returns. */
  x0: number;
  x1: number;
  /** The bin's share of the sample's days. */
  share: number;
  days: number;
}
export interface LossRule {
  /** The model's key: the selection id. */
  id: string;
  /** The rule's place on the return axis: minus the model's VaR. */
  x: number;
  var: number;
  es: number | null;
}
export interface LossFigure {
  bars: LossBar[];
  /** The fitted normal and Student-t, as shares of days per bin, where the response carries them. */
  normal: [number, number][];
  student: [number, number][];
  rules: LossRule[];
  /** The days in the histogram. */
  days: number;
  /** A log domain for the share axis that keeps a single day's bin visible; null when there is nothing to draw. */
  yDomain: [number, number] | null;
}

/** The histogram of daily returns with each usable model's VaR at `alpha` as a rule on the loss side. */
export function lossFigure(d: RiskSummaryOut | undefined, alpha: number): LossFigure {
  const none: LossFigure = { bars: [], normal: [], student: [], rules: [], days: 0, yDomain: null };
  const dist = d?.distribution;
  if (!dist || !Array.isArray(dist.centers) || !Array.isArray(dist.counts)) return none;
  const n = Math.min(dist.centers.length, dist.counts.length);
  const days = dist.counts.slice(0, n).reduce((a, c) => a + (finite(c) && c > 0 ? c : 0), 0);
  if (n < 2 || !(days > 0)) return none;
  const width = dist.centers[1] - dist.centers[0];
  if (!(width > 0)) return none;
  const bars: LossBar[] = [];
  for (let i = 0; i < n; i++) {
    const c = dist.centers[i];
    const k = dist.counts[i];
    if (!finite(c) || !finite(k) || k <= 0) continue;
    bars.push({ x0: c - width / 2, x1: c + width / 2, share: k / days, days: k });
  }
  const curve = (ys: number[] | null | undefined): [number, number][] => {
    if (!Array.isArray(ys)) return [];
    const out: [number, number][] = [];
    for (let i = 0; i < Math.min(n, ys.length); i++) if (finite(dist.centers[i]) && finite(ys[i]) && ys[i] > 0) out.push([dist.centers[i], ys[i] / days]);
    return out;
  };
  const shares = bars.map((b) => b.share);
  const rules = modelsAt(d, alpha).valid.map((m) => ({ id: m.model, x: -m.var, var: m.var, es: m.es }));
  return { bars, normal: curve(dist.normal_expected), student: curve(dist.t_expected), rules, days, yDomain: [Math.min(...shares) * 0.6, Math.max(...shares) * 1.5] };
}

/** True for a bin that lies wholly beyond a loss of `v` (its upper edge is at or below −v). */
export const beyond = (bar: LossBar, v: number): boolean => bar.x1 <= -v;

/**
 * A lane for each label so that labels side by side do not overlap: `asks` are the labels' left edges and widths in
 * pixels; a label takes the first lane whose last label ends before it starts.
 */
export function lanes(asks: { id: string; x: number; w: number }[], gap = 6): Map<string, number> {
  const ends: number[] = [];
  const out = new Map<string, number>();
  for (const a of [...asks].sort((p, q) => p.x - q.x)) {
    let lane = ends.findIndex((end) => end + gap <= a.x);
    if (lane < 0) lane = ends.length;
    ends[lane] = a.x + a.w;
    out.set(a.id, lane);
  }
  return out;
}

// ------------------------------------------------------------------- the backtest

export interface BacktestRead {
  card: Scorecard;
  /** 1-based rank by FZ0 loss, and how many models were ranked. */
  rank: number | null;
  n: number;
  alpha: number;
  /** The Kupiec test rejects the promised breach rate; null when it returned no p-value. */
  rejected: boolean | null;
  /** The independence test says the breaches cluster; null when it returned no p-value. */
  clustered: boolean | null;
}

/** The significance level the page's own cells use for a rejected test (portfolio/shared PValue). */
export const REJECT_BELOW = 0.05;

/** What the loaded backtest says of `model`; null when no backtest is loaded or it did not score the model. */
export function backtestOf(bt: BacktestOut | undefined, model: string): BacktestRead | null {
  const card = bt?.scorecards?.[model];
  if (!bt || !card) return null;
  const i = bt.ranking_by_fz0.indexOf(model);
  const k = card.kupiec?.p_value;
  const c = card.christoffersen?.p_value_ind;
  return { card, rank: i < 0 ? null : i + 1, n: bt.ranking_by_fz0.length, alpha: bt.alpha, rejected: finite(k) ? k < REJECT_BELOW : null, clustered: finite(c) ? c < REJECT_BELOW : null };
}

// ------------------------------------------------------------------- the atlas

/** The atlas scope: each reference book at (FHS VaR, t-copula VaR). A book without both is in the ledger only. */
export function atlasField(books: AtlasBook[]): ScopePoint[] {
  return books.flatMap((b) => (b.fhs && b.tcop && finite(b.fhs.var) && finite(b.tcop.var) ? [{ id: bookId(b.book), label: b.book.toUpperCase(), x: b.fhs.var, y: b.tcop.var, shape: "square" as const }] : []));
}

export interface BookStanding {
  book: AtlasBook;
  /** 1-based rank by FHS VaR, the largest first, among the books FHS ran for; null when FHS did not run for it. */
  rank: number | null;
  n: number;
}

export function bookStanding(books: AtlasBook[], book: string): BookStanding | null {
  const b = books.find((x) => x.book === book);
  if (!b) return null;
  const ranked = books.filter((x) => x.fhs).sort((p, q) => q.fhs!.var - p.fhs!.var);
  const i = ranked.findIndex((x) => x.book === book);
  return { book: b, rank: i < 0 ? null : i + 1, n: ranked.length };
}

export interface AtlasRead {
  n: number;
  /** The books with the largest and smallest FHS VaR; null when FHS ran for none. */
  hi: AtlasBook | null;
  lo: AtlasBook | null;
  /** Books where both methods ran, and in how many of them the t-copula VaR is the larger. */
  both: number;
  copulaHigher: number;
}

export function atlasRead(books: AtlasBook[]): AtlasRead {
  const ranked = books.filter((x) => x.fhs).sort((p, q) => q.fhs!.var - p.fhs!.var);
  const both = books.filter((b) => b.gap != null);
  return { n: books.length, hi: ranked[0] ?? null, lo: ranked.length ? ranked[ranked.length - 1] : null, both: both.length, copulaHigher: both.filter((b) => (b.gap as number) > 0).length };
}
