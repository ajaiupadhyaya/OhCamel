/**
 * The nav row: one plain word per nav route, as on the machine's bar (the function code stays
 * on hover and on the command line), the active one raised, and the command button. The site has
 * one look, so there is no theme toggle. On a narrow screen the words scroll inside their own
 * row; the page never scrolls sideways.
 */
import { useEffect, useRef } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { navRoutes, type RouteDef } from "../lib/routes";

/** The nav's words, by function code: the machine's bar says the site in plain words, and so does every page. */
export const NAV_WORDS: Record<string, string> = {
  FRONT: "Machine", MKTS: "Markets", RISK: "Risk", PORT: "Portfolios", OPT: "Optimizer", RSCH: "Research",
  VOL: "Volatility", RATES: "Rates", CO: "Companies", DECK: "Desk", SYS: "System",
};

function isActive(r: RouteDef, pathname: string, matched: boolean): boolean {
  if (matched) return true;
  // /company/:ticker is active on /company and /company/AAPL alike.
  return r.path.includes(":") && pathname.startsWith(r.path.split("/:")[0]);
}

export function FunctionNav({ onCommand, commandOpen = false }: { onCommand: () => void; commandOpen?: boolean }) {
  const { pathname } = useLocation();
  const row = useRef<HTMLElement>(null);

  // Keep the active code in view inside the row (narrow screens), without moving the page.
  useEffect(() => {
    const el = row.current;
    const a = el?.querySelector<HTMLElement>(".oc-fcode.active");
    if (!el || !a) return;
    const left = a.offsetLeft - el.offsetLeft;
    if (left < el.scrollLeft || left + a.offsetWidth > el.scrollLeft + el.clientWidth) el.scrollLeft = left - 8;
  }, [pathname]);

  return (
    <div className="oc-fnav">
      <nav aria-label="Sections" className="oc-fnav-codes" ref={row}>
        {navRoutes().map((r) => (
          <NavLink key={r.path} to={r.to} end={r.path === "/"} title={`${r.code} · ${r.title}`} className={({ isActive: m }) => `oc-fcode${isActive(r, pathname, m) ? " active" : ""}`}>
            {NAV_WORDS[r.code] ?? r.title}
          </NavLink>
        ))}
      </nav>
      <div className="oc-fnav-tools">
        <button
          type="button"
          className={`oc-ftool${commandOpen ? " active" : ""}`}
          onMouseDown={(e) => commandOpen && e.stopPropagation()}
          onClick={onCommand}
          aria-expanded={commandOpen}
          aria-label="CMD: command line (/ or Ctrl-K)"
          title="Command line — / or ⌘K"
        >
          <span className="oc-ftool-key" aria-hidden>
            /
          </span>
          <span className="oc-ftool-text">CMD</span>
        </button>
      </div>
    </div>
  );
}
