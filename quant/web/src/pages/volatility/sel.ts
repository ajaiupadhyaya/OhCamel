/** Volatility's selection, shared by every cell: an expiry's slice id or a cone horizon (`h:21`), and how to pick one. */
import { createContext, useContext } from "react";

export interface VolSel {
  sel: string | null;
  /** Select an expiry: its line lights and the chain views move to it. */
  pickExpiry: (slice: string) => void;
  /** Select a cone horizon (./model horizonId). */
  pick: (id: string) => void;
}

const NONE: VolSel = { sel: null, pickExpiry: () => {}, pick: () => {} };
export const VolSelContext = createContext<VolSel>(NONE);
export const useVolSel = (): VolSel => useContext(VolSelContext);
