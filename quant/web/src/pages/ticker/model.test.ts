import { describe, expect, it } from "vitest";
import { binIndex, binReturns, dailyReturns, isDayKey, scopeOf, standing, tape } from "./model";

const DATES = ["2026-01-02", "2026-01-05", "2026-01-06", "2026-01-07", "2026-01-08", "2026-01-09"];
const LEVELS = [100, 102, 99.96, null, 101, 103.02];

describe("dailyReturns", () => {
  it("keeps a session only when it and the prior close exist", () => {
    const d = dailyReturns(DATES, LEVELS);
    expect(d.map((x) => x.date)).toEqual(["2026-01-05", "2026-01-06", "2026-01-09"]);
    expect(d[0].r).toBeCloseTo(0.02, 12);
    expect(d[1].r).toBeCloseTo(-0.02, 12);
    expect(d[2].level).toBe(103.02);
  });
  it("is empty for an empty or single-close window", () => {
    expect(dailyReturns([], [])).toEqual([]);
    expect(dailyReturns(["2026-01-02"], [100])).toEqual([]);
  });
});

describe("binReturns", () => {
  it("puts zero on an edge and counts every session once", () => {
    const days = dailyReturns(DATES, LEVELS);
    const bins = binReturns(days);
    expect(bins.reduce((a, b) => a + b.n, 0)).toBe(days.length);
    expect(bins.some((b) => Math.abs(b.x0) < 1e-12 || Math.abs(b.x1) < 1e-12)).toBe(true);
    expect(bins.every((b) => b.x1 <= 1e-12 || b.x0 >= -1e-12)).toBe(true);
    for (const d of days) {
      const b = bins[binIndex(bins, d.r)];
      expect(d.r).toBeGreaterThanOrEqual(b.x0 - 1e-9);
      expect(d.r).toBeLessThanOrEqual(b.x1 + 1e-9);
    }
  });
  it("gives one bin when every return is the same, and none for no returns", () => {
    expect(binReturns([{ date: "a", r: -0.01, level: 1 }, { date: "b", r: -0.01, level: 1 }])).toEqual([{ x0: -0.01, x1: 0, n: 2 }]);
    expect(binReturns([{ date: "a", r: 0, level: 1 }])).toEqual([{ x0: 0, x1: 1, n: 1 }]);
    expect(binReturns([])).toEqual([]);
    expect(binIndex([], 0.1)).toBe(-1);
  });
});

describe("tape", () => {
  it("finds the last, worst and best sessions and counts the up and down days", () => {
    const t = tape(DATES, LEVELS);
    expect(t.last?.date).toBe("2026-01-09");
    expect(t.worst?.date).toBe("2026-01-06");
    expect(t.best?.date).toBe("2026-01-05");
    expect([t.up, t.down]).toEqual([2, 1]);
    expect(t.sd).toBeGreaterThan(0);
    expect(standing(t, t.worst!)).toEqual({ below: 0, above: 2, of: 3 });
  });
  it("has nothing to say about an empty window", () => {
    const t = tape([], []);
    expect(t).toMatchObject({ days: [], bins: [], last: null, worst: null, best: null, up: 0, down: 0, sd: null });
  });
  it("has no deviation from one return", () => {
    expect(tape(["a", "b"], [1, 1.1]).sd).toBeNull();
  });
});

describe("scopeOf", () => {
  it("draws a bar per bin and a pickable rule per day, losses toned", () => {
    const t = tape(DATES, LEVELS);
    const s = scopeOf(t, null);
    expect(s.bars.length).toBe(t.bins.length);
    expect(s.bars.every((b) => b.id === undefined)).toBe(true);
    expect(s.marks.map((m) => m.id)).toEqual(["last", "worst", "best"]);
    expect(s.marks.find((m) => m.id === "worst")).toMatchObject({ tone: "neg", pick: true, x: t.worst!.r });
    expect(s.marks.find((m) => m.id === "best")!.tone).toBeUndefined();
    expect(s.bars.filter((b) => b.tone === "neg").every((b) => b.x1 <= 1e-12)).toBe(true);
  });
  it("gives the selected day's bin the day's id, and ignores a selection that is not a day", () => {
    const t = tape(DATES, LEVELS);
    const s = scopeOf(t, "worst");
    const lit = s.bars.filter((b) => b.id === "worst");
    expect(lit.length).toBe(1);
    expect(t.worst!.r).toBeGreaterThanOrEqual(lit[0].x0 - 1e-9);
    expect(scopeOf(t, "XLK").bars.every((b) => b.id === undefined)).toBe(true);
    expect(isDayKey("XLK")).toBe(false);
    expect(isDayKey(null)).toBe(false);
  });
  it("folds the worst rule into the last when they are one session", () => {
    const t = tape(["a", "b", "c"], [100, 101, 90]);
    const s = scopeOf(t, null);
    expect(s.marks.map((m) => m.id)).toEqual(["last", "best"]);
    expect(s.marks[0].label).toContain("WORST");
  });
  it("is empty when there is nothing to draw", () => {
    expect(scopeOf(null, null)).toEqual({ bars: [], marks: [] });
    expect(scopeOf(tape([], []), "last")).toEqual({ bars: [], marks: [] });
  });
});
