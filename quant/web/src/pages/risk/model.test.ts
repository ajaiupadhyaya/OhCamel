import { describe, expect, it } from "vitest";
import type { BacktestOut, Estimate, RiskSummaryOut, Scorecard } from "../portfolio/types";
import { atlasBooks, atlasRows } from "./atlas";
import { atlasField, atlasRead, backtestOf, beyond, bookId, bookOf, bookStanding, conditionalGap, estimateOf, isInvalid, lanes, lossFigure, modelsAt, standing } from "./model";

const est = (model: string, alpha: number, v: number | null, es: number | null = v == null ? null : v * 1.2, extra: Partial<Estimate> = {}): Estimate => ({ model, alpha, horizon: 1, var: v, es, var_usd: v == null ? null : v * 1e6, es_usd: es == null ? null : es * 1e6, ...extra });

const summary = (estimates: Estimate[], distribution?: Partial<RiskSummaryOut["distribution"]>): RiskSummaryOut =>
  ({
    alphas: [0.99, 0.95],
    horizon: 1,
    estimates,
    distribution: { centers: [-0.03, -0.01, 0.01, 0.03], counts: [1, 40, 55, 4], normal_expected: [2, 38, 52, 8], t_expected: null, ...distribution },
  }) as unknown as RiskSummaryOut;

const three = summary([est("historical", 0.99, 0.02), est("gjr_garch", 0.99, 0.03), est("gaussian", 0.99, 0.015), est("historical", 0.95, 0.012), est("cornish_fisher", 0.99, 0.05, 0.06, { params: { valid_domain: false } }), est("evt_pot", 0.99, null, null, { error: "too few exceedances" })]);

describe("selection ids", () => {
  it("names a book apart from a model", () => {
    expect(bookId("core")).toBe("book:core");
    expect(bookOf("book:core")).toBe("core");
    expect(bookOf("gjr_garch")).toBeNull();
    expect(bookOf("book:")).toBeNull();
    expect(bookOf(null)).toBeNull();
  });
});

describe("modelsAt and standing", () => {
  it("ranks the usable models at one level, the largest loss first, and lists the rest", () => {
    const { valid, invalid } = modelsAt(three, 0.99);
    expect(valid.map((m) => m.model)).toEqual(["gjr_garch", "historical", "gaussian"]);
    expect(invalid.sort()).toEqual(["cornish_fisher", "evt_pot"]);
    expect(valid[0]).toMatchObject({ var: 0.03, varUsd: 30000 });
  });
  it("places a model among them, with the spread between the extremes", () => {
    const st = standing(modelsAt(three, 0.99).valid, "historical")!;
    expect(st.rank).toBe(2);
    expect(st.n).toBe(3);
    expect(st.hi.model).toBe("gjr_garch");
    expect(st.lo.model).toBe("gaussian");
    expect(st.spread).toBeCloseTo(2);
  });
  it("gives no rank to a model without a usable estimate, and nothing at all when no model returned one", () => {
    expect(standing(modelsAt(three, 0.99).valid, "evt_pot")!.rank).toBeNull();
    expect(standing(modelsAt(undefined, 0.99).valid, "historical")).toBeNull();
    expect(standing(modelsAt(three, 0.9).valid)).toBeNull();
  });
  it("has no spread when the smallest VaR is not positive", () => {
    expect(standing(modelsAt(summary([est("a", 0.99, 0.02), est("b", 0.99, 0)]), 0.99).valid)!.spread).toBeNull();
  });
  it("finds an estimate whether usable or not", () => {
    expect(estimateOf(three, 0.99, "evt_pot")?.error).toBe("too few exceedances");
    expect(estimateOf(three, 0.95, "gjr_garch")).toBeUndefined();
    expect(isInvalid(estimateOf(three, 0.99, "cornish_fisher"))).toBe(true);
    expect(isInvalid(undefined)).toBe(false);
  });
  it("compares the conditional models' mean VaR with the others'", () => {
    const { valid } = modelsAt(three, 0.99);
    expect(conditionalGap(valid, (e) => e.model === "gjr_garch")).toBeCloseTo(0.03 / 0.0175 - 1);
    expect(conditionalGap(valid, () => true)).toBeNull();
    expect(conditionalGap([], () => true)).toBeNull();
  });
});

describe("lossFigure", () => {
  it("draws each bin as its share of days and each usable model as a rule at minus its VaR", () => {
    const f = lossFigure(three, 0.99);
    expect(f.days).toBe(100);
    expect(f.bars).toHaveLength(4);
    expect(f.bars[0].x0).toBeCloseTo(-0.04);
    expect(f.bars[0].x1).toBeCloseTo(-0.02);
    expect(f.bars[0].share).toBeCloseTo(0.01);
    expect(f.rules.map((r) => r.id)).toEqual(["gjr_garch", "historical", "gaussian"]);
    expect(f.rules[0].x).toBeCloseTo(-0.03);
    expect(f.rules[0].es).toBeCloseTo(0.036);
    expect(f.normal).toHaveLength(4);
    expect(f.normal[1][1]).toBeCloseTo(0.38);
    expect(f.student).toEqual([]);
    expect(f.yDomain![0]).toBeLessThan(0.01);
    expect(f.yDomain![1]).toBeGreaterThan(0.55);
  });
  it("leaves out empty bins and values that are not numbers", () => {
    const f = lossFigure(summary([est("historical", 0.99, 0.02)], { counts: [0, 40, null as unknown as number, 4], t_expected: [1, 0, 30, 2] }), 0.99);
    expect(f.bars).toHaveLength(2);
    expect(f.days).toBe(44);
    expect(f.student).toHaveLength(3);
  });
  it("is empty without a response, without a histogram, or with no days", () => {
    for (const f of [lossFigure(undefined, 0.99), lossFigure({ estimates: [] } as unknown as RiskSummaryOut, 0.99), lossFigure(summary([], { counts: [0, 0, 0, 0] }), 0.99), lossFigure(summary([], { centers: [0.01], counts: [5] }), 0.99)]) {
      expect(f.bars).toEqual([]);
      expect(f.rules).toEqual([]);
      expect(f.yDomain).toBeNull();
    }
  });
  it("has bars but no rules when no model returned a value at the level", () => {
    const f = lossFigure(three, 0.9);
    expect(f.bars).toHaveLength(4);
    expect(f.rules).toEqual([]);
  });
  it("marks only the bins wholly beyond a loss", () => {
    const f = lossFigure(three, 0.99);
    expect(f.bars.map((b) => beyond(b, 0.02))).toEqual([true, false, false, false]);
    expect(f.bars.map((b) => beyond(b, 0.03))).toEqual([false, false, false, false]);
  });
});

describe("lanes", () => {
  it("gives overlapping labels different lanes and reuses a lane once it is free", () => {
    const got = lanes([
      { id: "a", x: 100, w: 60 },
      { id: "b", x: 120, w: 60 },
      { id: "c", x: 170, w: 30 },
      { id: "d", x: 400, w: 30 },
    ]);
    expect(got.get("a")).toBe(0);
    expect(got.get("b")).toBe(1);
    expect(got.get("c")).toBe(0);
    expect(got.get("d")).toBe(0);
    expect(lanes([]).size).toBe(0);
  });
});

describe("backtestOf", () => {
  const card = (k: number | null, ind: number | null): Scorecard => ({ T: 500, exceptions: 9, expected: 5, exception_rate: 0.018, kupiec: { lr: 1, p_value: k }, christoffersen: { lr_ind: 1, p_value_ind: ind, lr_cc: 1, p_value_cc: 0.2 }, traffic_light: { zone: "yellow", cumulative_probability: 0.9, exceptions: 9, T: 500, green_max: 8, yellow_max: 14 }, dq: null, acerbi_szekely_z2: null, quantile_score: null, fz0_loss: null, mean_var: null, mean_es: null });
  const bt = { alpha: 0.99, ranking_by_fz0: ["gjr_garch", "historical"], scorecards: { historical: card(0.01, 0.4), gjr_garch: card(null, null) } } as unknown as BacktestOut;
  it("reads a model's scorecard, its rank and whether the tests reject", () => {
    expect(backtestOf(bt, "historical")).toMatchObject({ rank: 2, n: 2, alpha: 0.99, rejected: true, clustered: false });
  });
  it("says nothing of a test that returned no p-value", () => {
    expect(backtestOf(bt, "gjr_garch")).toMatchObject({ rank: 1, rejected: null, clustered: null });
  });
  it("is null with no backtest loaded or a model it did not score", () => {
    expect(backtestOf(undefined, "historical")).toBeNull();
    expect(backtestOf(bt, "fhs")).toBeNull();
  });
});

describe("the atlas", () => {
  const rec = (book: string, method: string, v: number) => ({ book, method, alpha: 0.99, horizon: 1, var: v, es: v * 1.3 });
  const books = atlasBooks(atlasRows([rec("core", "fhs", 0.02), rec("core", "t_copula", 0.024), rec("spy", "fhs", 0.03), rec("spy", "t_copula", 0.028), rec("tlt", "fhs", 0.01)])!, 0.99, 1);
  it("places a book only when both methods ran for it", () => {
    const pts = atlasField(books);
    expect(pts.map((p) => p.id)).toEqual(["book:core", "book:spy"]);
    expect(pts[0]).toMatchObject({ label: "CORE", x: 0.02, y: 0.024 });
    expect(atlasField([])).toEqual([]);
  });
  it("ranks a book by simulated VaR and reads the whole atlas", () => {
    expect(bookStanding(books, "core")).toMatchObject({ rank: 2, n: 3 });
    expect(bookStanding(books, "nope")).toBeNull();
    const r = atlasRead(books);
    expect(r).toMatchObject({ n: 3, both: 2, copulaHigher: 1 });
    expect(r.hi?.book).toBe("spy");
    expect(r.lo?.book).toBe("tlt");
  });
  it("reads an empty atlas as empty", () => {
    expect(atlasRead([])).toEqual({ n: 0, hi: null, lo: null, both: 0, copulaHigher: 0 });
  });
});
