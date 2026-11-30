/**
 * The farm as the page's instrument reads it: the latest farm.sweep manifest and its leaderboard and cells tables,
 * through the same query keys ./Farm's cells use (./products useTable), so nothing is fetched twice.
 */
import { useMemo } from "react";
import { KINDS, absentLabel, manifestOf, useArtifact, useArtifactTable, type Manifest } from "../../lib/artifacts";
import type { FarmBoardRow, FarmCellRow } from "./types";

export type FarmState = "loading" | "not-run" | "unavailable" | "failed" | "ready";

export interface FarmData {
  state: FarmState;
  manifest: Manifest | null;
  board: FarmBoardRow[];
  cells: FarmCellRow[];
}

const NONE: never[] = [];

export function useFarm(): FarmData {
  const q = useArtifact(KINDS.farm);
  const m = useMemo(() => manifestOf(q.data), [q.data]);
  const listed = (t: string) => !m?.tables || m.tables.includes(t);
  const board = useArtifactTable(KINDS.farm, m?.id, "leaderboard", !!m && listed("leaderboard"));
  const cells = useArtifactTable(KINDS.farm, m?.id, "cells", !!m && listed("cells"));
  let state: FarmState = "ready";
  if (q.isLoading || board.isLoading || cells.isLoading) state = "loading";
  else if (q.isError) {
    const absent = absentLabel(q.error);
    state = absent === "NOT YET RUN" ? "not-run" : absent === "DATA UNAVAILABLE" ? "unavailable" : "failed";
  } else if (!m) state = "not-run";
  else if (board.isError || cells.isError) state = "failed";
  return { state, manifest: m, board: (board.data as FarmBoardRow[] | null | undefined) ?? NONE, cells: (cells.data as FarmCellRow[] | null | undefined) ?? NONE };
}
