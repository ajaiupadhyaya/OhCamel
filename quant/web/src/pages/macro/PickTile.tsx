/**
 * A headline figure that names one FRED series: the same label, value and caption as a small StatTile, as a button
 * that selects the series on the page (lit when it is the selection, half-lit when tied to it).
 */
import type { ReactNode } from "react";
import { selClass } from "../../instrument";
import { useMacroSel } from "./sel";

export function PickTile({ id, label, value, caption, name }: { id: string; label: ReactNode; value: ReactNode; caption?: ReactNode; name?: string }) {
  const { sel, peers, pick } = useMacroSel();
  return (
    <button type="button" data-sel className={`oc-stat oc-stat-sm mc-tile ${selClass(sel, id, peers)}`} aria-pressed={sel === id} aria-label={name} onClick={() => pick(id)}>
      <div className="oc-stat-label">
        <span>{label}</span>
      </div>
      <div className="oc-stat-value num">{value}</div>
      {caption && (
        <div className="oc-stat-foot">
          <span className="subtle">{caption}</span>
        </div>
      )}
    </button>
  );
}
