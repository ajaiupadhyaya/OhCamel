/**
 * The selection: one thing on the page, named in the URL (`?sel=XLK`) so a view is a link. Selecting it again, a
 * press on empty ground, or Esc clears it. Every cell reads the same selection, so the thing lights everywhere.
 */
import { useCallback, useEffect } from "react";
import { useSearchParams } from "react-router-dom";

export const SEL_PARAM = "sel";

export function useSelection(param: string = SEL_PARAM): [string | null, (id: string | null) => void] {
  const [params, setParams] = useSearchParams();
  const sel = params.get(param);
  const set = useCallback(
    (id: string | null) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (id == null || id === "" || prev.get(param) === id) next.delete(param);
          else next.set(param, id);
          return next;
        },
        { replace: true },
      );
    },
    [param, setParams],
  );
  useEffect(() => {
    if (sel == null) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      set(null);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [sel, set]);
  return [sel, set];
}

/** The class a mark of `id` takes: "on" when selected, "peer" when tied to the selection, "" otherwise. */
export function selClass(sel: string | null, id: string, peers?: ReadonlySet<string> | ReadonlyMap<string, unknown>): string {
  if (sel == null) return "";
  if (sel === id) return "on";
  return peers?.has(id) ? "peer" : "";
}
