import { describe, expect, it } from "vitest";
import { currentDcf, direction, frameOf, isMeasure, labelled, longestCagr, scopeLines, scoreFacts, standing, tracks } from "./model";
import type { DcfOut, Ratios, Scores } from "./types";

const frame = {
  index: ["2021-12-31", "2022-12-31", "2023-12-31", "2024-12-31"],
  columns: [],
  data: {
    revenue_growth: [null, 0.1, -0.05, 0.02],
    gross_margin: [0.4, 0.42, 0.41, 0.45],
    operating_margin: [0.2, 0.25, null, 0.3],
    net_margin: [null, null, null, -0.04],
    fcf_margin: [null, null, null, null],
    roic: [0.3, 0.3, 0.3, 0.3],
    debt_to_equity: [1, 2, 3, 4],
  },
};
const empty = { index: [], columns: [], data: {} };

describe("frameOf", () => {
  const d = { annual: frame, ttm: empty } as unknown as Ratios;
  it("reads fiscal years unless rolling windows are asked for and present", () => {
    expect(frameOf(d, "annual")).toEqual({ frame, basis: "annual" });
    expect(frameOf(d, "ttm")).toEqual({ frame, basis: "annual" });
    expect(frameOf({ annual: empty, ttm: frame } as unknown as Ratios, "ttm")).toEqual({ frame, basis: "ttm" });
    expect(frameOf(undefined, "annual")).toBeNull();
  });
});

describe("tracks", () => {
  const ts = tracks(frame);
  it("keeps the measures the frame reports, in order, and nothing else", () => {
    expect(ts.map((t) => t.key)).toEqual(["revenue_growth", "gross_margin", "operating_margin", "net_margin", "roic"]);
    expect(isMeasure("debt_to_equity")).toBe(false);
    expect(isMeasure("roic")).toBe(true);
    expect(isMeasure(null)).toBe(false);
  });
  it("reads first, latest, high, low and change off the reported values, skipping missing periods", () => {
    const rev = ts.find((t) => t.key === "revenue_growth")!;
    expect(rev.first).toMatchObject({ period: "2022-12-31", v: 0.1 });
    expect(rev.latest).toMatchObject({ period: "2024-12-31", v: 0.02 });
    expect(rev.high.period).toBe("2022-12-31");
    expect(rev.low.period).toBe("2023-12-31");
    expect(rev.change).toBeCloseTo(-0.08, 12);
    expect(ts.find((t) => t.key === "operating_margin")!.pts.map((p) => p.i)).toEqual([0, 1, 3]);
  });
  it("has no change for a measure reported once", () => {
    expect(ts.find((t) => t.key === "net_margin")!.change).toBeNull();
  });
  it("is empty for an empty or absent frame", () => {
    expect(tracks(empty)).toEqual([]);
    expect(tracks(null)).toEqual([]);
    expect(tracks(undefined)).toEqual([]);
  });
});

describe("standing and direction", () => {
  it("counts the other periods above and below the latest", () => {
    const ts = tracks(frame);
    expect(standing(ts.find((t) => t.key === "gross_margin")!)).toEqual({ above: 0, below: 3, of: 4 });
    expect(standing(ts.find((t) => t.key === "roic")!)).toEqual({ above: 0, below: 0, of: 4 });
    expect(standing(ts.find((t) => t.key === "net_margin")!)).toEqual({ above: 0, below: 0, of: 1 });
  });
  it("names a change, and says nothing of a missing one", () => {
    expect([direction(0.1), direction(-0.1), direction(0), direction(null), direction(undefined)]).toEqual(["rose", "fell", "held", null, null]);
  });
});

describe("scopeLines", () => {
  const ts = tracks(frame);
  it("draws a pickable line per measure with at least two periods, at the period's place in the frame", () => {
    const lines = scopeLines(ts, null);
    expect(lines.map((l) => l.id)).toEqual(["revenue_growth", "gross_margin", "operating_margin", "roic"]);
    expect(lines.every((l) => l.pick)).toBe(true);
    expect(lines.find((l) => l.id === "operating_margin")!.pts).toEqual([[0, 0.2], [1, 0.25], [3, 0.3]]);
  });
  it("leaves the label off a line that ends on top of a labelled one, the selection first", () => {
    // operating margin and ROIC both end at 0.30
    expect(labelled(ts, null).has("operating_margin")).toBe(true);
    expect(labelled(ts, null).has("roic")).toBe(false);
    expect(labelled(ts, "roic").has("roic")).toBe(true);
    expect(labelled(ts, "roic").has("operating_margin")).toBe(false);
    expect(scopeLines(ts, "roic").find((l) => l.id === "roic")!.label).toBe("ROIC");
  });
  it("tones a margin below zero as a loss, but not a fall in revenue", () => {
    const f = { ...frame, data: { ...frame.data, revenue_growth: [null, 0.1, 0.05, -0.02], net_margin: [0.1, 0.05, 0.01, -0.04] } };
    const lines = scopeLines(tracks(f), null);
    expect(lines.find((l) => l.id === "net_margin")!.tone).toBe("neg");
    expect(lines.find((l) => l.id === "revenue_growth")!.tone).toBeUndefined();
  });
  it("is empty with nothing to draw", () => {
    expect(scopeLines([], null)).toEqual([]);
    expect(labelled([], "roic").size).toBe(0);
  });
});

describe("longestCagr", () => {
  it("takes the longest horizon that has a value", () => {
    expect(longestCagr({ "1y": 0.02, "3y": 0.05, "5y": null })).toEqual({ years: 3, value: 0.05 });
    expect(longestCagr({ "1y": null })).toBeNull();
    expect(longestCagr(undefined)).toBeNull();
  });
});

describe("scoreFacts", () => {
  it("reads the tests, indices and zones that bear on the measures", () => {
    const s = {
      piotroski: { score: 7, signals: [{ name: "F_dMARGIN", description: "", value: 1, inputs: {} }, { name: "F_ACCRUAL", description: "", value: 0, inputs: {} }], missing: [], reference: "" },
      altman_z2: { z: 3.1, zone: "safe", components: [{ name: "X3", value: 0.2, coefficient: 6.72, contribution: 1.34 }], missing: [], reference: "" },
      beneish: { m: -2.5, flag: false, threshold: -1.78, indices: [{ name: "GMI", value: 0.98, coefficient: 0.528 }], missing: [], reference: "" },
      sloan: { ratio: -0.03, interpretation: "cash-backed", missing: [], reference: "" },
    } as unknown as Scores;
    const f = scoreFacts(s)!;
    expect([f.f, f.fOf, f.test("F_dMARGIN"), f.test("F_ACCRUAL"), f.test("F_ROA")]).toEqual([7, 2, 1, 0, null]);
    expect([f.index("GMI"), f.index("SGI")]).toEqual([0.98, null]);
    expect(f).toMatchObject({ m: -2.5, mFlag: false, mThreshold: -1.78, sloan: -0.03, sloanWords: "cash-backed", z2: 3.1, z2Zone: "safe", z2Ebit: { coefficient: 6.72, contribution: 1.34 } });
  });
  it("survives scores with nothing computed", () => {
    const bare = { piotroski: { score: null, signals: {}, missing: [], reference: "" }, altman_z2: { z: null, missing: [], reference: "" }, beneish: { m: null, missing: [], reference: "" }, sloan: { ratio: null, missing: [], reference: "" } } as unknown as Scores;
    const f = scoreFacts(bare)!;
    expect(f).toMatchObject({ f: null, fOf: 0, m: null, mFlag: null, mThreshold: null, sloan: null, sloanWords: null, z2: null, z2Zone: null, z2Ebit: null });
    expect(f.test("F_ROA")).toBeNull();
    expect(scoreFacts(undefined)).toBeNull();
  });
});

describe("currentDcf", () => {
  const base = { ticker: "A" } as unknown as DcfOut;
  const over = { ticker: "B" } as unknown as DcfOut;
  it("prefers the overridden run while the tab shows it", () => {
    expect(currentDcf([{ body: {}, active: true, data: base }, { body: { wacc: 0.1 }, active: true, data: over }])).toEqual({ data: over, overridden: true });
  });
  it("falls back to the derived run when no cell is showing one", () => {
    expect(currentDcf([{ body: { wacc: 0.1 }, active: false, data: over }, { body: {}, active: false, data: base }])).toEqual({ data: base, overridden: false });
  });
  it("is null when nothing has been computed", () => {
    expect(currentDcf([])).toBeNull();
    expect(currentDcf([{ body: {}, active: true, data: undefined }])).toBeNull();
    expect(currentDcf([{ body: { wacc: 0.1 }, active: false, data: over }])).toBeNull();
  });
});
