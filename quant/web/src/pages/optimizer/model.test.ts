import { describe, expect, it } from "vitest";
import { assets, bestSharpe, biggestMove, candidateId, candidates, field, holders, holdings, isCandidateId, limits, litMethod, litTickers, rankOf } from "./model";
import type { FrontierOut, OptimizeOut } from "./types";

const opt = (over: Record<string, unknown> = {}) =>
  ({
    universe: { tickers: ["SPY", "TLT", "GLD"], start: "2020-01-02", end: "2026-06-01", observations: 1600 },
    result: { method: "hrp", weights: { SPY: 0.5, TLT: 0.3, GLD: 0.2 }, expected_return: 0.07, volatility: 0.1, sharpe: 0.5, notes: [], ...over },
    assets: [
      { ticker: "SPY", expected_return: 0.1, volatility: 0.16, historical_mean: 0.11, sharpe: 0.5 },
      { ticker: "TLT", expected_return: 0.02, volatility: 0.14, historical_mean: 0.02, sharpe: null },
      { ticker: "GLD", expected_return: null, volatility: 0.15, historical_mean: 0.06, sharpe: null },
    ],
    method: { label: "Hierarchical risk parity" },
  }) as unknown as OptimizeOut;

const frontier = (over: Partial<FrontierOut> = {}) =>
  ({
    frontier: [
      { vol: 0.08, ret: 0.04, weights: {} },
      { vol: 0.1, ret: 0.07, weights: {} },
      { vol: 0.16, ret: 0.1, weights: {} },
    ],
    gmv: { vol: 0.08, ret: 0.04, weights: { TLT: 0.7, GLD: 0.3 } },
    tangency: { vol: 0.11, ret: 0.08, sharpe: 0.55, weights: { SPY: 0.6, GLD: 0.4, TLT: 0 } },
    cml: [
      { vol: 0, ret: 0.02 },
      { vol: 0.2, ret: 0.13 },
    ],
    assets: [
      { ticker: "SPY", ret: 0.1, vol: 0.16 },
      { ticker: "TLT", ret: 0.02, vol: 0.14 },
    ],
    overlay: [
      { method: "equal_weight", label: "Equal weight", ret: 0.06, vol: 0.12, sharpe: 0.33, weights: { SPY: 1 / 3, TLT: 1 / 3, GLD: 1 / 3 } },
      { method: "risk_parity", label: "Risk parity", error: "did not converge" },
    ],
    risk_free: { source: "market", annual: 0.02 },
    ...over,
  }) as unknown as FrontierOut;

describe("candidates", () => {
  it("is empty when no response has arrived", () => {
    expect(candidates({})).toEqual([]);
    expect(assets({})).toEqual([]);
    expect(field([], [])).toEqual({ points: [], links: [], lines: [] });
  });

  it("lists the chosen, the current, the frontier's two points and every other method, in that order", () => {
    const c = candidates({ opt: opt(), frontier: frontier(), current: opt({ method: "min_variance", weights: { SPY: 1, TLT: 0, GLD: 0 }, expected_return: 0.1, volatility: 0.16, sharpe: 0.5 }) });
    expect(c.map((x) => x.id)).toEqual(["pf.chosen", "pf.current", "pf.tangency", "pf.gmv", "pf.equal_weight", "pf.risk_parity"]);
    expect(c[0]).toMatchObject({ code: "CHOSEN · HRP", method: "hrp", title: "Hierarchical risk parity", ret: 0.07, vol: 0.1 });
    // the current portfolio is an evaluation, not a method's solution
    expect(c[1].method).toBeUndefined();
  });

  it("gives the minimum-variance point a Sharpe from the response's risk-free rate, and none without one", () => {
    const gmv = (f: FrontierOut) => candidates({ frontier: f }).find((x) => x.kind === "gmv");
    expect(gmv(frontier())?.sharpe).toBeCloseTo((0.04 - 0.02) / 0.08);
    expect(gmv(frontier({ risk_free: { source: null } }))?.sharpe).toBeNull();
  });

  it("keeps a failed method with its error and no figures, and a missing tangency out", () => {
    const c = candidates({ frontier: frontier({ tangency: null }) });
    expect(c.some((x) => x.kind === "tangency")).toBe(false);
    expect(c.find((x) => x.id === "pf.risk_parity")).toMatchObject({ ret: null, vol: null, sharpe: null, weights: null, error: "did not converge" });
  });

  it("treats a non-finite figure as missing", () => {
    expect(candidates({ opt: opt({ expected_return: null, sharpe: NaN }) })[0]).toMatchObject({ ret: null, sharpe: null, vol: 0.1 });
  });
});

describe("assets", () => {
  it("places the frontier's assets, with the optimiser's Sharpe and historical mean", () => {
    expect(assets({ opt: opt(), frontier: frontier() })).toEqual([
      { ticker: "SPY", ret: 0.1, vol: 0.16, sharpe: 0.5, historical: 0.11 },
      { ticker: "TLT", ret: 0.02, vol: 0.14, sharpe: null, historical: 0.02 },
    ]);
  });
  it("falls back to the optimiser's own assets when the frontier is absent", () => {
    expect(assets({ opt: opt() }).map((a) => [a.ticker, a.ret])).toEqual([
      ["SPY", 0.1],
      ["TLT", 0.02],
      ["GLD", null],
    ]);
  });
});

describe("field", () => {
  const c = candidates({ opt: opt(), frontier: frontier() });
  const a = assets({ opt: opt() });
  const f = field(c, a, frontier());

  it("draws a point only for what has both a volatility and an expected return", () => {
    expect(f.points.map((p) => p.id)).toEqual(["pf.chosen", "pf.tangency", "pf.gmv", "pf.equal_weight", "SPY", "TLT"]);
    expect(f.points.find((p) => p.id === "pf.chosen")).toMatchObject({ x: 0.1, y: 0.07, shape: "square" });
    expect(f.points.find((p) => p.id === "SPY")).toMatchObject({ x: 0.16, y: 0.1, tone: "dim" });
  });

  it("ties a candidate to the assets it holds by the weight, skipping zero weights and assets with no point", () => {
    expect(f.links.filter((l) => l.a === "pf.chosen")).toEqual([
      { a: "pf.chosen", b: "SPY", v: 0.5 },
      { a: "pf.chosen", b: "TLT", v: 0.3 },
    ]);
    expect(f.links.filter((l) => l.a === "pf.tangency")).toEqual([{ a: "pf.tangency", b: "SPY", v: 0.6 }]);
    expect(f.links.some((l) => l.a === "pf.risk_parity")).toBe(false);
  });

  it("draws the frontier and, with a tangency, the capital market line", () => {
    expect(f.lines.map((l) => l.id)).toEqual(["frontier", "cml"]);
    expect(f.lines[0].pts).toEqual([
      [0.08, 0.04],
      [0.1, 0.07],
      [0.16, 0.1],
    ]);
    expect(f.lines[1]).toMatchObject({ dashed: true, tone: "dim" });
    expect(field(c, a, frontier({ tangency: null })).lines.map((l) => l.id)).toEqual(["frontier"]);
    expect(field(c, a).lines).toEqual([]);
  });
});

describe("readings", () => {
  const c = candidates({ opt: opt(), frontier: frontier() });

  it("holdings are sorted by absolute weight and drop what is not held", () => {
    expect(holdings({ A: 0.1, B: -0.6, C: 0, D: 0.0001, E: NaN })).toEqual([
      ["B", -0.6],
      ["A", 0.1],
    ]);
    expect(holdings(null)).toEqual([]);
  });

  it("biggestMove names the weight that changes most and the one-way turnover", () => {
    const m = biggestMove({ SPY: 0.5, TLT: 0.3, GLD: 0.2 }, { SPY: 1 });
    expect(m?.move).toMatchObject({ ticker: "SPY", from: 1, to: 0.5 });
    expect(m?.move.diff).toBeCloseTo(-0.5);
    expect(m?.turnover).toBeCloseTo(0.5);
    expect(biggestMove({ SPY: 1 }, { SPY: 1 })).toBeNull();
    expect(biggestMove({ SPY: 1 }, null)).toBeNull();
    expect(biggestMove(undefined, { SPY: 1 })).toBeNull();
  });

  it("bestSharpe ignores candidates without one", () => {
    expect(bestSharpe(c)?.id).toBe("pf.tangency");
    expect(bestSharpe([])).toBeNull();
    expect(bestSharpe(candidates({ frontier: frontier({ tangency: null, overlay: [], risk_free: { source: null } }) }))).toBeNull();
  });

  it("rankOf ranks among those with the figure, either way round", () => {
    expect(rankOf(c, "pf.chosen", "sharpe")).toEqual({ rank: 2, of: 4 });
    expect(rankOf(c, "pf.gmv", "vol", true)).toEqual({ rank: 1, of: 4 });
    expect(rankOf(c, "pf.risk_parity", "sharpe")).toBeNull();
    expect(rankOf(c, "pf.nothing", "sharpe")).toBeNull();
  });

  it("holders lists who holds an asset, most first", () => {
    expect(holders(c, "GLD").map(([x, w]) => [x.id, w])).toEqual([
      ["pf.tangency", 0.4],
      ["pf.equal_weight", 1 / 3],
      ["pf.gmv", 0.3],
      ["pf.chosen", 0.2],
    ]);
    expect(holders(c, "XYZ")).toEqual([]);
  });

  it("limits reads the response's constraints and nothing else", () => {
    expect(limits({ min_weight: 0, max_weight: 0.4, bounds: { SPY: [0, 0.2] }, max_gross: null, max_turnover: 0.5, current_weights: {} })).toEqual({ min: 0, max: 0.4, bounded: ["SPY"], gross: null, turnover: 0.5 });
    expect(limits({})).toEqual({ min: null, max: null, bounded: [], gross: null, turnover: null });
    expect(limits(undefined)).toBeNull();
  });

  it("the selection lights an asset itself, or the assets and the method of a candidate", () => {
    expect(isCandidateId(candidateId("chosen"))).toBe(true);
    expect(isCandidateId("SPY")).toBe(false);
    expect(isCandidateId(null)).toBe(false);
    expect([...litTickers(null, c)]).toEqual([]);
    expect([...litTickers("SPY", c)]).toEqual(["SPY"]);
    expect([...litTickers("pf.gmv", c)]).toEqual(["TLT", "GLD"]);
    expect([...litTickers("pf.risk_parity", c)]).toEqual([]);
    expect(litMethod("pf.chosen", c)).toBe("hrp");
    expect(litMethod("pf.equal_weight", c)).toBe("equal_weight");
    expect(litMethod("pf.tangency", c)).toBeNull();
    expect(litMethod("SPY", c)).toBeNull();
  });
});
