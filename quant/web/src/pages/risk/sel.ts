/**
 * Risk's shared state, read by every cell: the selection (a model's key, or `book:<name>` for a reference book), and
 * the controls the scope and the cells must agree on (the models' confidence and horizon, the atlas's). Outside a
 * provider every field is inert, so a cell rendered alone keeps its own controls.
 */
import { createContext, useContext } from "react";
import type { BacktestOut } from "../portfolio/types";

export type Alpha = "0.95" | "0.99";
export type Horizon = "1" | "10";

export interface Levels {
  alpha: Alpha;
  h: Horizon;
  setAlpha: (a: Alpha) => void;
  setH: (h: Horizon) => void;
}

export interface RiskSel {
  sel: string | null;
  pick: (id: string) => void;
  /** The models' confidence and horizon, when the page owns them. */
  models: Levels | null;
  /** The atlas's confidence and horizon, when the page owns them. */
  atlas: Levels | null;
  /** The backtest cell hands the page its loaded response, so the reading can say a model's result. */
  reportBacktest: (d: BacktestOut | undefined) => void;
}

const NONE: RiskSel = { sel: null, pick: () => {}, models: null, atlas: null, reportBacktest: () => {} };
export const RiskSelContext = createContext<RiskSel>(NONE);
export const useRiskSel = (): RiskSel => useContext(RiskSelContext);
