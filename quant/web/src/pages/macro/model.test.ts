import { describe, expect, it } from "vitest";
import { FIXTURE } from "../machine/fixture";
import { lineageOf, nodeId } from "../../instrument/lineage";
import { TREASURY_SERIES, agoWords, changeAt, curveFacts, curveScope, lineLabel, nth, parAt, seriesOfTenor, spreadBp, tenorFacts, tenorId, tenorWords, tiedTo } from "./model";
import type { CurveOut } from "./types";

const TENORS = [1 / 12, 0.25, 2, 5, 10, 30];
const NOW = [4.4, 4.3, 3.9, 4.0, 4.25, 4.8];
const AGO = [4.5, 4.45, 4.1, 4.05, 4.2, 4.65];
const table = { t: [], discount: [], zero: [], inst_forward: [], forward_1y: [] };
const nodes = { t: [], zero: [], discount: [], par: null };
const change = (now: number[], then: number[]) => Object.fromEntries(TENORS.map((t, i) => [String(t), 100 * (now[i] - then[i])]));

function curve(over: Partial<CurveOut> = {}): CurveOut {
  return {
    date: "2026-11-27",
    par: { tenors: TENORS, yields: NOW },
    curve: table,
    nodes,
    fits: {},
    method: {},
    compare: [
      { label: "1M", date: "2026-10-27", par: { tenors: TENORS, yields: AGO }, change_bp: change(NOW, AGO) },
      { label: "1Y", error: "no curve on or before 2025-11-27" },
    ],
    ...over,
  };
}

describe("tenor names", () => {
  it("maps each tenor to its FRED series and back to a selection id", () => {
    expect(seriesOfTenor(10)).toBe("DGS10");
    expect(seriesOfTenor(0.08333333333333333)).toBe("DGS1MO");
    expect(seriesOfTenor(4)).toBeNull();
    expect(tenorId(0.25)).toBe("DGS3MO");
    expect(tenorId(4)).toBe("UST:4Y");
    expect(Object.keys(TREASURY_SERIES)).toHaveLength(11);
  });
  it("writes tenors, comparison tokens and ordinals in words", () => {
    expect([0.25, 1, 10].map(tenorWords)).toEqual(["3-month", "1-year", "10-year"]);
    expect(agoWords("1M")).toBe("1 month earlier");
    expect(agoWords("2y")).toBe("2 years earlier");
    expect(agoWords("2024-03-12")).toBe("on 12 Mar 2024");
    expect(lineLabel("1y")).toBe("1Y ago");
    expect(lineLabel("2024-03-12")).toBe("12 Mar 24");
    expect([1, 2, 3, 4, 11, 12, 13, 22, 87].map(nth)).toEqual(["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "22nd", "87th"]);
  });
  it("names machine nodes the way the graph does; a series the graph lacks has no lineage", () => {
    expect(nodeId.fred("VIXCLS")).toBe("f:VIXCLS");
    expect(lineageOf(FIXTURE, nodeId.fred("VIXCLS"))).not.toBeNull();
    expect(lineageOf(FIXTURE, nodeId.fred("DGS4"))).toBeNull();
  });
});

describe("parAt / changeAt / spreadBp", () => {
  const d = curve();
  it("reads the response's own values", () => {
    expect(parAt(d, 10)).toBe(4.25);
    expect(parAt(d, 7)).toBeNull();
    expect(parAt(undefined, 10)).toBeNull();
    expect(changeAt(d.compare[0], 10)).toBeCloseTo(5, 6);
    expect(changeAt(d.compare[1], 10)).toBeNull();
    expect(spreadBp(d, 10, 2)).toBeCloseTo(35, 6);
    expect(spreadBp(d, 10, 7)).toBeNull();
  });
});

describe("curveScope", () => {
  it("nothing to draw without a curve, or with a curve that quotes nothing", () => {
    expect(curveScope(undefined)).toEqual({ points: [], lines: [], links: [] });
    expect(curveScope(curve({ par: { tenors: [], yields: [] } }))).toEqual({ points: [], lines: [], links: [] });
  });
  it("a point per quoted maturity at (months, yield); today's line and one dashed line per good comparison", () => {
    const s = curveScope(curve());
    expect(s.points.map((p) => p.id)).toEqual(["DGS1MO", "DGS3MO", "DGS2", "DGS5", "DGS10", "DGS30"]);
    expect(s.points[4]).toMatchObject({ label: "10Y", x: 120, y: 4.25 });
    expect(s.lines.map((l) => l.id)).toEqual(["now", "vs:1M"]);
    expect(s.lines[1]).toMatchObject({ label: "1M ago", dashed: true, tone: "dim" });
    expect(s.lines[0].pts[0]).toEqual([1, 4.4]);
  });
  it("drops a maturity whose yield is missing, from the points and from the line", () => {
    const s = curveScope(curve({ par: { tenors: TENORS, yields: [4.4, null as unknown as number, 3.9, NaN, 4.25, 4.8] } }));
    expect(s.points.map((p) => p.label)).toEqual(["1M", "2Y", "10Y", "30Y"]);
    expect(s.lines[0].pts).toHaveLength(4);
  });
  it("ties each maturity to the 2-year and the 10-year once, longer minus shorter", () => {
    const s = curveScope(curve());
    expect(s.links).toHaveLength(9);
    const tie = (a: string, b: string) => s.links.find((l) => l.a === a && l.b === b)?.v;
    expect(tie("DGS2", "DGS10")).toBeCloseTo(0.35, 6);
    expect(tie("DGS3MO", "DGS2")).toBeCloseTo(-0.4, 6);
    expect(tie("DGS10", "DGS30")).toBeCloseTo(0.55, 6);
    expect([...tiedTo(s, "DGS5")].sort()).toEqual(["DGS10", "DGS2"]);
    expect(tiedTo(s, "DGS10").size).toBe(5);
    expect(tiedTo(s, null).size).toBe(0);
    expect(tiedTo(s, "UNRATE").size).toBe(0);
  });
  it("no ties when the curve quotes neither anchor", () => {
    expect(curveScope(curve({ par: { tenors: [1, 5], yields: [4, 4.1] }, compare: [] })).links).toEqual([]);
  });
});

describe("tenorFacts", () => {
  it("the yield, each change the response states, the anchors against it, and its rank", () => {
    const f = tenorFacts(curve(), "DGS5")!;
    expect(f).toMatchObject({ t: 5, y: 4.0, date: "2026-11-27", rank: 5, n: 6 });
    expect(f.changes).toHaveLength(1);
    expect(f.changes[0]).toMatchObject({ label: "1M", date: "2026-10-27" });
    expect(f.changes[0].bp).toBeCloseTo(-5, 6);
    expect(f.ties.map((t) => t.id)).toEqual(["DGS2", "DGS10"]);
    expect(f.ties[0].bp).toBeCloseTo(-10, 6);
    expect(f.ties[1].bp).toBeCloseTo(25, 6);
  });
  it("an anchor is not tied to itself", () => {
    expect(tenorFacts(curve(), "DGS10")!.ties.map((t) => t.id)).toEqual(["DGS2"]);
  });
  it("null for no curve, no selection, or a series the curve does not quote", () => {
    expect(tenorFacts(undefined, "DGS10")).toBeNull();
    expect(tenorFacts(curve(), null)).toBeNull();
    expect(tenorFacts(curve(), "DGS7")).toBeNull();
    expect(tenorFacts(curve(), "UNRATE")).toBeNull();
  });
  it("a comparison without a change for the tenor drops out", () => {
    const d = curve();
    d.compare[0].change_bp = { "10": 5 };
    expect(tenorFacts(d, "DGS5")!.changes).toEqual([]);
  });
});

describe("curveFacts", () => {
  it("the ends, the slopes and the largest move per comparison; a failed comparison is named", () => {
    const f = curveFacts(curve())!;
    expect(f).toMatchObject({ date: "2026-11-27", n: 6, short: { t: 1 / 12, y: 4.4 }, long: { t: 30, y: 4.8 }, y2: 3.9, y10: 4.25 });
    expect(f.s2s10).toBeCloseTo(35, 6);
    expect(f.s3m10y).toBeCloseTo(-5, 6);
    expect(f.moves).toHaveLength(1);
    expect(f.moves[0]).toMatchObject({ label: "1M", t: 2 });
    expect(f.moves[0].bp).toBeCloseTo(-20, 6);
    expect(f.failed).toEqual([{ label: "1Y", error: "no curve on or before 2025-11-27" }]);
  });
  it("slopes are null when a leg is missing; null when nothing is quoted", () => {
    const f = curveFacts(curve({ par: { tenors: [1, 5], yields: [4, 4.1] }, compare: [] }))!;
    expect(f.s2s10).toBeNull();
    expect(f.s3m10y).toBeNull();
    expect(f.moves).toEqual([]);
    expect(curveFacts(undefined)).toBeNull();
    expect(curveFacts(curve({ par: { tenors: [], yields: [] } }))).toBeNull();
  });
});
