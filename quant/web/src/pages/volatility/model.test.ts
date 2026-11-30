import { describe, expect, it } from "vitest";
import { CONE_IDS, FORWARD, REALIZED, SPOT, coneLines, coneMarks, coneRow, contractCounts, expiryRead, horizonId, horizonOf, notesOf, realizedNow, smileLines, smileMarks, termShape, ties } from "./model";
import type { ConeRow, Realized, SliceSummary, SmileSlice, Surface, TermRow } from "./types";

const term = (slice: string, dte: number, atm: number | null, forward = 100): TermRow => ({ slice, expiry: slice, T: dte / 365, dte, forward, discount: 1, rate: 0.04, div_yield: 0.01, settlement: "PM", n_smile: 20, atm_iv: atm });
const smile = (slice: string, dte: number, ok = true, k: number[] = [-0.1, 0, 0.1], iv: (number | null)[] = [0.25, 0.2, 0.18]): SmileSlice =>
  ({ slice, T: dte / 365, dte, fit: { butterfly: { arbitrage_free: ok } }, market: { k: [], iv: [], iv_bid: [], iv_ask: [], strike: [], type: [] }, curve: { k, iv } }) as unknown as SmileSlice;
const summary = (slice: string, n: number, valid: number): SliceSummary => ({ slice, n_contracts: n, n_valid: valid }) as SliceSummary;

const surface = (over: Partial<Surface> = {}): Surface =>
  ({
    underlying: "SPY",
    spot: 100,
    iv_spot: 100,
    as_of: "2026-11-27",
    term_structure: [term("2026-12-18", 21, 0.2, 100), term("2027-01-15", 49, 0.22, 102), term("2027-06-18", 203, 0.19, 104)],
    smiles: [smile("2026-12-18", 21), smile("2027-01-15", 49, false), smile("2027-06-18", 203)],
    expiries: [summary("2026-12-18", 400, 300), summary("2027-01-15", 380, 250), summary("2027-06-18", 200, 90)],
    errors: { "2027-01-15": "parity fit fell back to neighbours" },
    ...over,
  }) as Surface;

const cone: ConeRow[] = [
  { horizon: 10, min: 0.05, max: 0.6, mean: 0.16, p10: 0.08, p25: 0.1, p50: 0.14, p75: 0.19, p90: 0.26, current: 0.12, current_pctile: 0.4, n_windows: 2500 },
  { horizon: 21, min: 0.06, max: 0.5, mean: 0.16, p10: 0.09, p25: 0.11, p50: 0.15, p75: 0.19, p90: 0.25, current: 0.21, current_pctile: 0.81, n_windows: 2490 },
];

describe("selection ids", () => {
  it("round-trips a horizon and rejects everything else", () => {
    expect(horizonOf(horizonId(21))).toBe(21);
    expect(horizonOf("2026-12-18")).toBeNull();
    expect(horizonOf("h:x")).toBeNull();
    expect(horizonOf(null)).toBeNull();
  });
});

describe("smileLines", () => {
  it("draws one pickable line per fitted expiry at strike / spot, toned when the butterfly check fails", () => {
    const lines = smileLines(surface());
    expect(lines.map((l) => l.id)).toEqual(["2026-12-18", "2027-01-15", "2027-06-18"]);
    expect(lines.every((l) => l.pick)).toBe(true);
    expect(lines[0].pts[1]).toEqual([1, 0.2]); // k = 0 at F = S
    expect(lines[1].pts[1][0]).toBeCloseTo(1.02); // the forward of the second expiry over spot
    expect(lines[0].pts[0][0]).toBeCloseTo(Math.exp(-0.1));
    expect(lines.map((l) => l.tone)).toEqual([undefined, "neg", undefined]);
    expect(lines.map((l) => l.label)).toEqual(["21D", "49D", "203D"]);
  });
  it("skips null vols, lines with fewer than two points, and expiries without a forward", () => {
    const s = surface({ smiles: [smile("2026-12-18", 21, true, [-0.1, 0, 0.1], [0.25, null, 0.18]), smile("2027-01-15", 49, true, [0], [0.2]), smile("2099-01-01", 9000)] });
    const lines = smileLines(s);
    expect(lines.map((l) => l.id)).toEqual(["2026-12-18"]);
    expect(lines[0].pts).toHaveLength(2);
  });
  it("labels only the nearest and farthest expiry when there are many", () => {
    const many = Array.from({ length: 10 }, (_, i) => `2027-01-${String(i + 10)}`);
    const lines = smileLines(surface({ term_structure: many.map((m, i) => term(m, 30 + i, 0.2)), smiles: many.map((m, i) => smile(m, 30 + i)) }));
    expect(lines.filter((l) => l.label).map((l) => l.id)).toEqual([many[0], many[9]]);
  });
  it("is empty without a surface or a spot", () => {
    expect(smileLines(undefined)).toEqual([]);
    expect(smileLines(surface({ iv_spot: 0 }))).toEqual([]);
    expect(smileLines(surface({ smiles: [] }))).toEqual([]);
  });
});

describe("smileMarks", () => {
  const fmt = (v: number) => String(v);
  it("rules spot; adds the selected expiry's forward and the realized vol when they exist", () => {
    expect(smileMarks(surface(), null, null, fmt)).toEqual([{ id: SPOT, label: "spot 100", x: 1 }]);
    const m = smileMarks(surface(), "2027-01-15", { vol: 0.17, window: 21 }, fmt);
    expect(m.map((x) => x.id)).toEqual([SPOT, FORWARD, REALIZED]);
    expect(m[1].x).toBeCloseTo(1.02);
    expect(m[2]).toMatchObject({ y: 0.17, label: "realized 21D" });
  });
  it("draws no forward for a selection the surface does not list, and nothing without a surface", () => {
    expect(smileMarks(surface(), "h:21", null, fmt).map((x) => x.id)).toEqual([SPOT]);
    expect(smileMarks(undefined, null, { vol: 0.2, window: 21 }, fmt)).toEqual([]);
  });
});

describe("ties", () => {
  it("ties the selection to the marks it is read against, and nothing when nothing is selected", () => {
    expect(ties(null, [SPOT])).toEqual([]);
    expect(ties("2026-12-18", [SPOT, FORWARD])).toEqual([
      { a: "2026-12-18", b: SPOT, v: 1 },
      { a: "2026-12-18", b: FORWARD, v: 1 },
    ]);
    expect(ties("current", CONE_IDS).some((l) => l.b === "current")).toBe(false);
  });
});

describe("the cone", () => {
  it("draws the bands and today over the horizon, and a pickable rule per horizon", () => {
    const lines = coneLines(cone);
    expect(lines.map((l) => l.id)).toEqual(CONE_IDS);
    expect(lines.find((l) => l.id === "current")?.pts).toEqual([
      [10, 0.12],
      [21, 0.21],
    ]);
    expect(lines.filter((l) => l.pick)).toEqual([]);
    expect(coneMarks(cone)).toEqual([
      { id: "h:10", label: "10D", x: 10, tone: "dim", pick: true },
      { id: "h:21", label: "21D", x: 21, tone: "dim", pick: true },
    ]);
  });
  it("is empty with no cone or a single horizon", () => {
    expect(coneLines(undefined)).toEqual([]);
    expect(coneLines([cone[0]])).toEqual([]);
    expect(coneMarks(undefined)).toEqual([]);
  });
  it("finds a horizon's row", () => {
    const r = { cone } as Realized;
    expect(coneRow(r, 21)?.current).toBe(0.21);
    expect(coneRow(r, 63)).toBeNull();
    expect(coneRow(r, null)).toBeNull();
    expect(coneRow(undefined, 21)).toBeNull();
  });
});

describe("termShape", () => {
  it("reads the direction from the nearest and farthest expiry with an ATM vol", () => {
    const sh = termShape(surface().term_structure);
    expect(sh?.dir).toBe("falling");
    expect([sh?.first.slice, sh?.last.slice]).toEqual(["2026-12-18", "2027-06-18"]);
    expect(termShape([term("a", 10, 0.1), term("b", 20, 0.2)])?.dir).toBe("rising");
    expect(termShape([term("a", 10, 0.2), term("b", 20, 0.2)])?.dir).toBe("flat");
  });
  it("skips expiries without an ATM vol and is null with fewer than two", () => {
    expect(termShape([term("a", 10, 0.3), term("b", 20, 0.2), term("c", 30, null)])?.last.slice).toBe("b");
    expect(termShape([term("a", 10, 0.3), term("c", 30, null)])).toBeNull();
    expect(termShape(undefined)).toBeNull();
  });
});

describe("contractCounts", () => {
  it("sums listed and usable contracts", () => {
    expect(contractCounts(surface().expiries)).toEqual({ listed: 980, valid: 640, expiries: 3 });
    expect(contractCounts(undefined)).toEqual({ listed: 0, valid: 0, expiries: 0 });
  });
});

describe("expiryRead", () => {
  it("ranks the expiry by ATM vol and finds its neighbours in time", () => {
    const e = expiryRead(surface(), "2027-01-15");
    expect(e).toMatchObject({ rank: 1, ranked: 3, error: "parity fit fell back to neighbours" });
    expect([e?.nearer?.slice, e?.farther?.slice]).toEqual(["2026-12-18", "2027-06-18"]);
    expect(e?.summary?.n_contracts).toBe(380);
    expect(e?.smile?.slice).toBe("2027-01-15");
    const first = expiryRead(surface(), "2026-12-18");
    expect(first?.nearer).toBeUndefined();
    expect(first?.rank).toBe(2);
  });
  it("has no rank without an ATM vol, and is null for what the surface does not list", () => {
    const s = surface({ term_structure: [term("2026-12-18", 21, null), term("2027-01-15", 49, 0.22)], smiles: [], expiries: [] });
    expect(expiryRead(s, "2026-12-18")).toMatchObject({ rank: null, ranked: 1, summary: undefined, smile: undefined });
    expect(expiryRead(s, "h:21")).toBeNull();
    expect(expiryRead(s, null)).toBeNull();
    expect(expiryRead(undefined, "2026-12-18")).toBeNull();
  });
});

describe("realizedNow and notesOf", () => {
  it("reads the response's own window and estimator, and is null when the value is missing", () => {
    const r = { window: 21, estimator: "yang_zhang", current: { "21": { yang_zhang: 0.17 } } } as unknown as Realized;
    expect(realizedNow(r)).toEqual({ vol: 0.17, window: 21, estimator: "yang_zhang" });
    expect(realizedNow({ ...r, current: { "21": { yang_zhang: null } } } as unknown as Realized)).toBeNull();
    expect(realizedNow({ ...r, window: 63 } as Realized)).toBeNull();
    expect(realizedNow(undefined)).toBeNull();
  });
  it("lists notes whether they come as a list, a string or not at all", () => {
    expect(notesOf({ notes: ["a", "b"] })).toEqual(["a", "b"]);
    expect(notesOf({ notes: "a" })).toEqual(["a"]);
    expect(notesOf({})).toEqual([]);
    expect(notesOf(undefined)).toEqual([]);
  });
});
