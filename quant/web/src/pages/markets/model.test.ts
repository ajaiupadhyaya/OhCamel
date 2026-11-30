import { describe, expect, it } from "vitest";
import type { Overview, OverviewRow } from "./data";
import { correlations, entries, field, isLevel, meanCorrelation, peersOf, rankOf } from "./model";

const row = (ticker: string, extra: Partial<OverviewRow> = {}): OverviewRow => ({ ticker, name: `${ticker} name`, error: null, last: 100, ret_1d: 0.01, vol_1m_ann: 0.2, ...extra });
const overview = (label: string, rows: OverviewRow[], corr?: Overview["correlation_1y"]): Overview => ({ universe: label, label, as_of: "2026-11-27", rows, correlation_1y: corr });

const sectors = overview("Sectors", [row("XLK", { ret_1d: 0.028, vol_1m_ann: 0.59 }), row("XLU", { ret_1d: -0.003, vol_1m_ann: 0.15 }), row("XLE", { error: "XLE: no data" })], {
  tickers: ["XLK", "XLU", "XLE"],
  matrix: [
    [1, -0.03, null],
    [-0.03, 1, 0.2],
    [null, 0.2, 1],
  ],
  n_obs: 250,
});
const basket = overview("Custom", [row("XLK", { name: "XLK" }), row("TLT", { ret_1d: -0.012 }), row("^VIX", { ret_1d: -0.11 })]);

describe("entries", () => {
  it("keeps the first good row for a ticker, so the named group wins over the bare basket", () => {
    const e = entries([sectors, basket]);
    expect(e.get("XLK")?.group.label).toBe("Sectors");
    expect(e.get("TLT")?.group.label).toBe("Custom");
  });
  it("leaves out failed rows and tolerates an overview that has not loaded", () => {
    const e = entries([undefined, sectors]);
    expect(e.has("XLE")).toBe(false);
    expect(e.size).toBe(2);
  });
});

describe("correlations", () => {
  const c = correlations([sectors, undefined, basket]);
  it("reads the matrix both ways and skips the diagonal and missing cells", () => {
    expect(c.get("XLK")?.get("XLU")).toBe(-0.03);
    expect(c.get("XLU")?.get("XLK")).toBe(-0.03);
    expect(c.get("XLK")?.has("XLK")).toBe(false);
    expect(c.get("XLK")?.has("XLE")).toBe(false);
  });
  it("orders a ticker's peers strongest first, and has none for an unknown ticker", () => {
    expect(peersOf(c, "XLU")).toEqual([["XLE", 0.2], ["XLK", -0.03]]);
    expect(peersOf(c, "TLT")).toEqual([]);
  });
});

describe("field", () => {
  const f = field(
    [
      { overview: sectors, shape: "circle" },
      { overview: basket, shape: "diamond" },
      { overview: undefined, shape: "square" },
    ],
    "ret_1d",
  );
  it("places each instrument once, at its volatility and the period's return, with its group's shape", () => {
    expect(f.points.map((p) => p.id)).toEqual(["XLK", "XLU", "TLT"]);
    expect(f.points[0]).toMatchObject({ x: 0.59, y: 0.028, shape: "circle" });
    expect(f.points[2].shape).toBe("diamond");
  });
  it("marks a fall, and leaves out a failed row and an index level", () => {
    expect(f.points.find((p) => p.id === "XLU")?.tone).toBe("neg");
    expect(f.points.find((p) => p.id === "XLK")?.tone).toBeUndefined();
    expect(f.points.some((p) => p.id === "XLE" || p.id === "^VIX")).toBe(false);
  });
  it("draws one link per published pair whose two ends are both placed", () => {
    expect(f.links).toEqual([{ a: "XLK", b: "XLU", v: -0.03 }]);
  });
  it("leaves out an instrument with no return for the period or no volatility", () => {
    const o = overview("X", [row("A", { ret_1y: null }), row("B", { vol_1m_ann: null, ret_1y: 0.1 }), row("C", { vol_1m_ann: 0, ret_1y: 0.1 }), row("D", { ret_1y: 0.2 })]);
    expect(field([{ overview: o, shape: "circle" }], "ret_1y").points.map((p) => p.id)).toEqual(["D"]);
  });
  it("is empty before anything has loaded", () => {
    expect(field([{ overview: undefined, shape: "circle" }], "ret_1d")).toEqual({ points: [], links: [] });
  });
});

describe("rankOf and meanCorrelation", () => {
  it("ranks largest first among rows that have the value", () => {
    expect(rankOf(sectors.rows, "XLK", (r) => r.ret_1d)).toBe(1);
    expect(rankOf(sectors.rows, "XLU", (r) => r.ret_1d)).toBe(2);
    expect(rankOf(sectors.rows, "XLE", (r) => r.ret_1d)).toBeNull();
  });
  it("averages the published off-diagonal pairs and counts them", () => {
    const m = meanCorrelation(sectors)!;
    expect(m.pairs).toBe(2);
    expect(m.mean).toBeCloseTo((-0.03 + 0.2) / 2);
  });
  it("is null without a matrix", () => {
    expect(meanCorrelation(basket)).toBeNull();
    expect(meanCorrelation(undefined)).toBeNull();
  });
  it("knows an index level by its caret", () => {
    expect(isLevel("^VIX")).toBe(true);
    expect(isLevel("SPY")).toBe(false);
  });
});
