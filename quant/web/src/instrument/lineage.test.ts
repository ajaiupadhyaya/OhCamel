import { describe, expect, it } from "vitest";
import type { Edge, MachineOut, MNode } from "../pages/machine/types";
import { lineageOf, machineHref, nodeId } from "./lineage";

const node = (id: string, k: MNode["k"], extra: Partial<MNode> = {}): MNode => ({ id, k, l: id, n: id, ring: "daily", at: {}, m: {}, ...extra });

function graph(edges: Edge[] = []): MachineOut {
  const nodes = [
    node("j:ingest.bars_daily", "job"), // 0
    node("d:XLK", "series"), // 1
    node("m:XLK", "series"), // 2
    node("o:XLK", "series"), // 3
    node("j:risk.mc_atlas", "job"), // 4
    node("j:farm.sweep", "job"), // 5
    node("st:xsmom", "strategy", { m: { symbols: ["XLK", "XLF"] } }), // 6
    node("st:bad", "strategy", { m: { symbols: "XLK" } }), // 7: a malformed symbols field
    node("d:BTC-USD", "series"), // 8
  ];
  return { asof: "2026-11-30T00:00:00Z", nodes, edges, runs: [], x: { fires: [] }, provenance: [], notes: [] };
}

describe("lineageOf", () => {
  const out = graph([
    [0, 1, "write"],
    [1, 4, "read"],
    [1, 5, "read"],
    [1, 5, "read"], // a repeated edge is listed once
    [0, 8, "write"],
  ]);

  it("gives what a series reads and feeds, one hop each way", () => {
    const l = lineageOf(out, "d:XLK")!;
    expect(l.reads.map((n) => n.id)).toEqual(["j:ingest.bars_daily"]);
    expect(l.feeds.map((n) => n.id)).toEqual(["j:risk.mc_atlas", "j:farm.sweep"]);
  });
  it("names the other tracks kept for the ticker and the strategies that trade it", () => {
    const l = lineageOf(out, "d:XLK")!;
    expect(l.tracks).toEqual(["minute", "options"]);
    expect(l.strategies.map((n) => n.id)).toEqual(["st:xsmom"]);
  });
  it("says nothing it does not know: no tracks, no strategies, nothing fed", () => {
    const l = lineageOf(out, "d:BTC-USD")!;
    expect(l.tracks).toEqual([]);
    expect(l.strategies).toEqual([]);
    expect(l.feeds).toEqual([]);
  });
  it("is null for a node the graph does not carry", () => {
    expect(lineageOf(out, "d:NOPE")).toBeNull();
  });
  it("skips an edge whose end is not a node, without throwing", () => {
    const bad = graph([[1, 99, "read"], [-1, 1, "write"], [1.5 as number, 4, "read"], [1, 4, "read"]]);
    expect(lineageOf(bad, "d:XLK")!.feeds.map((n) => n.id)).toEqual(["j:risk.mc_atlas"]);
  });
  it("gives a job its series, and no tracks or strategies", () => {
    const l = lineageOf(out, "j:farm.sweep")!;
    expect(l.reads.map((n) => n.id)).toEqual(["d:XLK"]);
    expect(l.tracks).toEqual([]);
    expect(l.strategies).toEqual([]);
  });
});

describe("ids and links", () => {
  it("builds the machine's node ids", () => {
    expect(nodeId.ticker("SPY")).toBe("d:SPY");
    expect(nodeId.fred("DGS10")).toBe("f:DGS10");
    expect(nodeId.job("farm.sweep")).toBe("j:farm.sweep");
    expect(nodeId.product("risk.mc_atlas")).toBe("p:risk.mc_atlas");
  });
  it("links to the node's reading on the machine, encoding the id", () => {
    expect(machineHref("d:^VIX")).toBe("/?sel=d%3A%5EVIX&tab=read");
  });
});
