/** Markets' selection, shared by every cell: the selected ticker, what it is tied to, and how to pick one. */
import { createContext, useContext } from "react";

export interface MarketsSel {
  sel: string | null;
  /** Tickers tied to the selection by a 1-year correlation at or above the page's threshold. */
  peers: ReadonlySet<string>;
  pick: (ticker: string) => void;
}

const NONE: MarketsSel = { sel: null, peers: new Set(), pick: () => {} };
export const MarketsSelContext = createContext<MarketsSel>(NONE);
export const useMarketsSel = (): MarketsSel => useContext(MarketsSelContext);

/** A correlation at or above this ties two instruments: the scope's loom and the ledger's "peer" light. */
export const PEER = 0.6;
