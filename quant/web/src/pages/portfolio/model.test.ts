import { describe, expect, it } from "vitest";
import { DIAGONAL, PEER, correlationsOf, field, meanCorrelation, notesOf, peersOf, placed, rankOf, shape, tiedTo } from "./model";
import type { DecompPosition, DecompositionOut } from "./types";

const pos = (ticker: string, weight: number, pct_var: number, extra: Partial<DecompPosition> = {}): DecompPosition => ({ ticker, weight, pct_var, vol_annualized: 0.2, ...extra }) as DecompPosition;

const book = (positions: DecompPosition[], correlation?: DecompositionOut["correlation"]): DecompositionOut =>
  ({ positions, correlation: correlation ?? { index: [], columns: [], data: {} }, alpha: 0.99, horizon: 1 }) as unknown as DecompositionOut;

const corr3: DecompositionOut["correlation"] = {
  index: ["SPY", "QQQ", "TLT"],
  columns: ["SPY", "QQQ", "TLT"],
  data: { SPY: [1, 0.9, -0.3], QQQ: [0.9, 1, null], TLT: [-0.3, null, 1] },
};
const d = book([pos("SPY", 0.5, 0.55), pos("QQQ", 0.2, 0.4), pos("TLT", 0.3, 0.05)], corr3);

describe("correlationsOf", () => {
  const c = correlationsOf(corr3);
  it("reads the frame both ways and skips the diagonal and missing cells", () => {
    expect(c.get("SPY")?.get("QQQ")).toBe(0.9);
    expect(c.get("QQQ")?.get("SPY")).toBe(0.9);
    expect(c.get("SPY")?.has("SPY")).toBe(false);
    expect(c.get("QQQ")?.has("TLT")).toBe(false);
  });
  it("is empty for a frame that has not loaded", () => {
    expect(correlationsOf(undefined).size).toBe(0);
    expect(correlationsOf(null).size).toBe(0);
  });
  it("orders peers strongest first, and ties only those at or above the threshold", () => {
    expect(peersOf(c, "SPY")).toEqual([
      ["QQQ", 0.9],
      ["TLT", -0.3],
    ]);
    expect(peersOf(c, "GLD")).toEqual([]);
    expect(0.9).toBeGreaterThanOrEqual(PEER);
    expect([...tiedTo(c, "SPY")]).toEqual(["QQQ"]);
    expect(tiedTo(c, null).size).toBe(0);
  });
});

describe("field", () => {
  const f = field(d);
  it("places each holding at its weight and its share of risk", () => {
    expect(f.points.map((p) => [p.id, p.x, p.y])).toEqual([
      ["SPY", 0.5, 0.55],
      ["QQQ", 0.2, 0.4],
      ["TLT", 0.3, 0.05],
    ]);
  });
  it("ties each published pair once", () => {
    expect(f.links).toEqual([
      { a: "SPY", b: "QQQ", v: 0.9 },
      { a: "SPY", b: "TLT", v: -0.3 },
    ]);
  });
  it("draws the line where risk equals weight across the data's extent, from zero", () => {
    expect(f.lines).toHaveLength(1);
    expect(f.lines[0].id).toBe(DIAGONAL);
    expect(f.lines[0].pts).toEqual([
      [0, 0],
      [0.55, 0.55],
    ]);
    expect(f.lines[0].pick).toBeUndefined();
  });
  it("marks a short as a diamond and carries the line below zero for it", () => {
    const s = field(book([pos("SPY", 1.2, 1.1), pos("TLT", -0.2, -0.1)]));
    expect(s.points.map((p) => p.shape)).toEqual(["circle", "diamond"]);
    expect(s.lines[0].pts).toEqual([
      [-0.2, -0.2],
      [1.2, 1.2],
    ]);
  });
  it("leaves out a position with a missing weight or share, and its links", () => {
    const g = field(book([pos("SPY", 0.5, 0.6), pos("QQQ", 0.5, NaN), pos("TLT", null as unknown as number, 0.4)], corr3));
    expect(g.points.map((p) => p.id)).toEqual(["SPY"]);
    expect(g.links).toEqual([]);
  });
  it("is empty with no response, and with no positions", () => {
    expect(field(undefined)).toEqual({ points: [], links: [], lines: [] });
    expect(field(book([]))).toEqual({ points: [], links: [], lines: [] });
  });
});

describe("shape", () => {
  it("counts the book and finds its largest and riskiest holdings", () => {
    const s = shape(d)!;
    expect(s.n).toBe(3);
    expect(s.longs).toBe(3);
    expect(s.shorts).toBe(0);
    expect(s.gross).toBeCloseTo(1);
    expect(s.net).toBeCloseTo(1);
    expect(s.largest?.ticker).toBe("SPY");
    expect(s.riskiest?.ticker).toBe("SPY");
    expect(s.over).toBe(2);
    expect(s.toMove).toBeCloseTo(0.25);
    expect(s.effective).toBeCloseTo(1 / (0.25 + 0.04 + 0.09));
  });
  it("reads an equal-weight book as that many positions", () => {
    expect(shape(book([pos("A", 0.25, 0.25), pos("B", 0.25, 0.25), pos("C", 0.25, 0.25), pos("D", 0.25, 0.25)]))!.effective).toBeCloseTo(4);
  });
  it("counts shorts and measures gross and net apart", () => {
    const s = shape(book([pos("SPY", 1.2, 1.1), pos("TLT", -0.2, -0.1)]))!;
    expect(s.shorts).toBe(1);
    expect(s.gross).toBeCloseTo(1.4);
    expect(s.net).toBeCloseTo(1);
  });
  it("is null with no response or no placeable position", () => {
    expect(shape(undefined)).toBeNull();
    expect(shape(book([]))).toBeNull();
    expect(shape(book([pos("SPY", 1, NaN)]))).toBeNull();
  });
});

describe("rankOf, meanCorrelation, notesOf, placed", () => {
  it("ranks largest first and has no rank for an unknown ticker or a missing value", () => {
    const rows = placed(d);
    expect(rankOf(rows, "QQQ", (p) => p.pct_var)).toBe(2);
    expect(rankOf(rows, "QQQ", (p) => p.weight)).toBe(3);
    expect(rankOf(rows, "GLD", (p) => p.weight)).toBeNull();
    expect(rankOf(rows, "SPY", () => null)).toBeNull();
  });
  it("averages each pair once and is null with no pair", () => {
    const m = meanCorrelation(correlationsOf(corr3))!;
    expect(m.pairs).toBe(2);
    expect(m.mean).toBeCloseTo(0.3);
    expect(meanCorrelation(new Map())).toBeNull();
  });
  it("reads notes as a list however they were sent", () => {
    expect(notesOf({ notes: ["a", "b"] })).toEqual(["a", "b"]);
    expect(notesOf({ notes: "a" })).toEqual(["a"]);
    expect(notesOf({})).toEqual([]);
    expect(notesOf(undefined)).toEqual([]);
  });
});
