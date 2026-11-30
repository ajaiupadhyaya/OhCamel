/** The Optimizer's selection, shared by every cell: the selected asset or candidate portfolio, and how to pick one. */
import { createContext, useContext } from "react";
import type { Candidate } from "./model";
import type { MethodName } from "./types";

export interface OptSel {
  sel: string | null;
  /** The selected candidate portfolio, when the selection is one. */
  candidate: Candidate | null;
  /** Tickers the selection lights: the asset itself, or the assets the selected candidate holds. */
  tickers: ReadonlySet<string>;
  /** The method the selection names (the selected method, or the chosen portfolio's). */
  method: MethodName | null;
  /** Every candidate portfolio the responses carry: a table row that names one of them can select it. */
  candidates: readonly Candidate[];
  pick: (id: string) => void;
}

const NONE: OptSel = { sel: null, candidate: null, tickers: new Set(), method: null, candidates: [], pick: () => {} };
export const OptSelContext = createContext<OptSel>(NONE);
export const useOptSel = (): OptSel => useContext(OptSelContext);
