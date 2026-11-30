/**
 * Portfolio's selection, shared by every cell: the selected holding's ticker, the holdings tied to it, and how to
 * pick one. Outside the Portfolio page (Risk reuses the strip and ShareRows) there is no provider: `pick` is
 * absent and those cells render as they always did.
 */
import { createContext, useContext } from "react";

export interface PortfolioSel {
  sel: string | null;
  /** Holdings tied to the selection by a correlation at or above the page's threshold (model.PEER). */
  peers: ReadonlySet<string>;
  pick?: (ticker: string) => void;
}

const NONE: PortfolioSel = { sel: null, peers: new Set() };
export const PortfolioSelContext = createContext<PortfolioSel>(NONE);
export const usePortfolioSel = (): PortfolioSel => useContext(PortfolioSelContext);
