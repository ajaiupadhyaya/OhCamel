/** Rates & Macro's selection, shared by every tab: the selected FRED series id, what it is tied to, and how to pick one. */
import { createContext, useContext } from "react";

export interface MacroSel {
  sel: string | null;
  /** Series tied to the selection on the curve (the 2-year and the 10-year for a maturity). */
  peers: ReadonlySet<string>;
  pick: (id: string) => void;
}

const NONE: MacroSel = { sel: null, peers: new Set(), pick: () => {} };
export const MacroSelContext = createContext<MacroSel>(NONE);
export const useMacroSel = (): MacroSel => useContext(MacroSelContext);
