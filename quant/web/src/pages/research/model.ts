/**
 * Research's instrument, pure: the strategy farm (farm.sweep) as a field of cells, each at its out-of-sample
 * Sharpe against its deflated Sharpe, with the charter's gate as a rule; the counts and ranks the reading says.
 * Every value is a field of the artifact's leaderboard or cells table; the thresholds are ./derive's CHARTER.
 */
import type { ScopeMark, ScopePoint } from "../../instrument";
import { fmtNum } from "../../lib/format";
import { CHARTER, failedGates } from "./derive";
import type { FarmBoardRow, FarmCellRow } from "./types";

const finite = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);

/** The machine's node for a farm cell (machine/graph.py: `c:<strategy>@<universe>`), from the row's own fields. */
export const cellNode = (c: Pick<FarmCellRow, "strategy" | "universe">): string => `c:${c.strategy}@${c.universe}`;

export const universeWords = (u: string | null | undefined): string => (u ? u.replace(/_/g, " ") : "");

/** True when the artifact's verdict is FAIL, or its detail names a failed gate (an INSUFFICIENT DATA cell can). */
export const failedAGate = (r: Pick<FarmBoardRow, "verdict" | "detail">): boolean => r.verdict === "FAIL" || failedGates(r.detail).length > 0;

export const DSR_GATE = "gate:dsr";

export interface FarmField {
  points: ScopePoint[];
  marks: ScopeMark[];
  /** Leaderboard rows with no out-of-sample Sharpe or no deflated Sharpe: in the ledger, not in the figure. */
  unplaced: number;
}

/** The scope: each leaderboard cell at (out-of-sample Sharpe, farm-deflated Sharpe); the DSR gate as a rule. */
export function farmField(board: FarmBoardRow[], nameOf: (strategy: string) => string = (s) => s): FarmField {
  const points: ScopePoint[] = [];
  const seen = new Set<string>();
  let unplaced = 0;
  for (const r of board) {
    if (seen.has(r.cell_id)) continue;
    seen.add(r.cell_id);
    if (!finite(r.oos_sharpe_ann) || !finite(r.dsr_farm)) {
      unplaced++;
      continue;
    }
    const failed = failedAGate(r);
    points.push({
      id: r.cell_id,
      label: r.cell_id,
      name: `${nameOf(r.strategy)}, ${universeWords(r.universe)}, ${r.verdict}`,
      x: r.oos_sharpe_ann,
      y: r.dsr_farm,
      shape: r.verdict === "PASS" ? "square" : r.verdict === "FAIL" ? "circle" : "diamond",
      tone: failed ? "neg" : r.verdict === "PASS" ? undefined : "dim",
    });
  }
  const marks: ScopeMark[] = points.length ? [{ id: DSR_GATE, label: `DSR gate ${fmtNum(CHARTER.dsr, 2)}`, y: CHARTER.dsr }] : [];
  return { points, marks, unplaced };
}

export interface GateCount {
  code: string;
  /** The rule in words, with the charter's threshold. */
  rule: string;
  /** Cells whose value meets the rule. */
  passed: number;
  /** Cells that carry a value for the gate. */
  measured: number;
}

/** How many leaderboard cells meet each charter gate the leaderboard carries a value for. */
export function gateCounts(board: FarmBoardRow[]): GateCount[] {
  const gate = (code: string, rule: string, value: (r: FarmBoardRow) => number | null | undefined, ok: (v: number) => boolean): GateCount => {
    const vals = board.map(value).filter(finite);
    return { code, rule, passed: vals.filter(ok).length, measured: vals.length };
  };
  return [
    gate("DSR", `at least ${fmtNum(CHARTER.dsr, 2)}`, (r) => r.dsr_farm, (v) => v >= CHARTER.dsr),
    gate("PSR", `at least ${fmtNum(CHARTER.psr, 2)}`, (r) => r.psr, (v) => v >= CHARTER.psr),
    gate("holdout", "a positive return", (r) => r.holdout_return, (v) => v > 0),
    gate("bootstrap", "a positive lower bound", (r) => r.boot_lo5, (v) => v > 0),
    gate("SPA", `p at most ${fmtNum(CHARTER.spa, 2)}`, (r) => r.spa_p, (v) => v <= CHARTER.spa),
  ].filter((g) => g.measured > 0);
}

const byDsr = (board: FarmBoardRow[]): FarmBoardRow[] => board.filter((r) => finite(r.dsr_farm)).sort((a, b) => (b.dsr_farm as number) - (a.dsr_farm as number));

/** The cell with the highest farm-deflated Sharpe; null when no cell has one. */
export function bestByDsr(board: FarmBoardRow[]): FarmBoardRow | null {
  return byDsr(board)[0] ?? null;
}

/** 1-based rank of a cell by farm-deflated Sharpe among the cells that have one; null when it has none. */
export function rankByDsr(board: FarmBoardRow[], cellId: string): { rank: number; of: number } | null {
  const ranked = byDsr(board);
  const i = ranked.findIndex((r) => r.cell_id === cellId);
  return i < 0 ? null : { rank: i + 1, of: ranked.length };
}

export type FarmPick = { kind: "board"; row: FarmBoardRow; cell: FarmCellRow | undefined } | { kind: "cell"; cell: FarmCellRow };

/** What a selection names: a leaderboard cell, a cell with no leaderboard row (skipped), or nothing the farm has. */
export function pickOf(sel: string | null, board: FarmBoardRow[], cells: FarmCellRow[]): FarmPick | null {
  if (sel == null) return null;
  const cell = cells.find((c) => c.cell_id === sel);
  const row = board.find((r) => r.cell_id === sel);
  if (row) return { kind: "board", row, cell };
  return cell ? { kind: "cell", cell } : null;
}

export interface FarmTally {
  cells: number;
  ran: number;
  skipped: number;
  pass: number;
  fail: number;
  insufficient: number;
}

/** The run in counts: every cell, the ones that ran and were skipped, and the leaderboard's verdicts. */
export function tally(board: FarmBoardRow[], cells: FarmCellRow[]): FarmTally {
  const count = (v: string) => board.filter((r) => r.verdict === v).length;
  const skipped = cells.filter((c) => c.status === "skipped").length;
  return { cells: cells.length, ran: cells.length ? cells.length - skipped : board.length, skipped, pass: count("PASS"), fail: count("FAIL"), insufficient: count("INSUFFICIENT DATA") };
}
