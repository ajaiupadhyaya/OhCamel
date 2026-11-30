import { describe, expect, it } from "vitest";
import { CHARTER } from "./derive";
import { DSR_GATE, bestByDsr, cellNode, failedAGate, farmField, gateCounts, pickOf, rankByDsr, tally } from "./model";
import type { FarmBoardRow, FarmCellRow } from "./types";

const row = (cell_id: string, verdict: string, over: Partial<FarmBoardRow> = {}): FarmBoardRow => {
  const [strategy, universe] = cell_id.split("@");
  return { cell_id, strategy, universe, verdict, detail: null, dsr_farm: 0.5, psr: 0.6, oos_sharpe_ann: 0.4, holdout_return: 0.02, boot_lo5: 0.1, pbo: 0.3, spa_p: 0.05, n_combos: 16, selected_params: null, data_asof: null, ran_at: null, ...over };
};
const board = [
  row("xsmom@sectors", "PASS", { dsr_farm: 0.97, psr: 0.99, oos_sharpe_ann: 0.9 }),
  row("sma_trend@us_equity_indices", "FAIL", { dsr_farm: 0.12, oos_sharpe_ann: -0.2, holdout_return: -0.02, boot_lo5: -0.1, spa_p: 0.4, detail: "FAILED DSR 0.12 (NEEDS >= 0.95), HOLDOUT_POSITIVE -0.02 (NEEDS > 0)" }),
  row("tsmom@commodities", "INSUFFICIENT DATA", { dsr_farm: null, psr: null, spa_p: null }),
];
const cells: FarmCellRow[] = [
  ...board.map((r) => ({ cell_id: r.cell_id, strategy: r.strategy, universe: r.universe, status: "ok", reason: null, ran_at: null })),
  { cell_id: "pairs@sectors", strategy: "pairs", universe: "sectors", status: "skipped", reason: "800 common live sessions (< 1512 for walk-forward)", ran_at: null },
];

describe("farmField", () => {
  it("places each cell at its out-of-sample Sharpe and deflated Sharpe, failures in the signal tone", () => {
    const f = farmField(board, (s) => s.toUpperCase());
    expect(f.points.map((p) => [p.id, p.x, p.y, p.tone, p.shape])).toEqual([
      ["xsmom@sectors", 0.9, 0.97, undefined, "square"],
      ["sma_trend@us_equity_indices", -0.2, 0.12, "neg", "circle"],
    ]);
    expect(f.points[0].name).toBe("XSMOM, sectors, PASS");
  });

  it("draws the charter's DSR gate at the page's own threshold", () => {
    const [gate] = farmField(board).marks;
    expect(gate.id).toBe(DSR_GATE);
    expect(gate.y).toBe(CHARTER.dsr);
  });

  it("leaves a cell with a missing value out of the figure and counts it", () => {
    expect(farmField(board).unplaced).toBe(1);
    expect(farmField([row("a@b", "PASS", { oos_sharpe_ann: null })]).points).toEqual([]);
  });

  it("is empty, with no gate drawn, when the farm has no cell", () => {
    expect(farmField([])).toEqual({ points: [], marks: [], unplaced: 0 });
  });

  it("draws a cell once when the leaderboard repeats it", () => {
    expect(farmField([board[0], board[0]]).points).toHaveLength(1);
  });

  it("marks an insufficient cell whose detail names a failed gate as failed, and one without as dim", () => {
    const ins = row("a@b", "INSUFFICIENT DATA", { detail: "2 OF 7 REGIMES · FAILED DSR 0.12 (NEEDS >= 0.95)" });
    expect(failedAGate(ins)).toBe(true);
    expect(farmField([ins]).points[0].tone).toBe("neg");
    expect(farmField([row("a@b", "INSUFFICIENT DATA")]).points[0].tone).toBe("dim");
  });
});

describe("gateCounts", () => {
  it("counts the cells meeting each gate among those that carry its value", () => {
    const by = Object.fromEntries(gateCounts(board).map((g) => [g.code, [g.passed, g.measured]]));
    expect(by).toEqual({ DSR: [1, 2], PSR: [1, 2], holdout: [2, 3], bootstrap: [2, 3], SPA: [1, 2] });
  });

  it("drops a gate no cell has a value for, and is empty for an empty farm", () => {
    expect(gateCounts([row("a@b", "PASS", { spa_p: null })]).map((g) => g.code)).not.toContain("SPA");
    expect(gateCounts([])).toEqual([]);
  });
});

describe("ranks and picks", () => {
  it("names the best cell by deflated Sharpe and ranks among the cells that have one", () => {
    expect(bestByDsr(board)?.cell_id).toBe("xsmom@sectors");
    expect(rankByDsr(board, "sma_trend@us_equity_indices")).toEqual({ rank: 2, of: 2 });
    expect(rankByDsr(board, "tsmom@commodities")).toBeNull();
    expect(bestByDsr([])).toBeNull();
    expect(bestByDsr([board[2]])).toBeNull();
  });

  it("resolves a selection to a leaderboard cell, a skipped cell, or nothing", () => {
    expect(pickOf("xsmom@sectors", board, cells)?.kind).toBe("board");
    expect(pickOf("pairs@sectors", board, cells)?.kind).toBe("cell");
    expect(pickOf("nope@nowhere", board, cells)).toBeNull();
    expect(pickOf(null, board, cells)).toBeNull();
  });

  it("builds the machine node id from the cell's own strategy and universe", () => {
    expect(cellNode(cells[3])).toBe("c:pairs@sectors");
  });

  it("tallies the run, and an empty farm is all zeros", () => {
    expect(tally(board, cells)).toEqual({ cells: 4, ran: 3, skipped: 1, pass: 1, fail: 1, insufficient: 1 });
    expect(tally([], [])).toEqual({ cells: 0, ran: 0, skipped: 0, pass: 0, fail: 0, insufficient: 0 });
  });
});
