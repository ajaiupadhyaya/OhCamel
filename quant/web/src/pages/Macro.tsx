/**
 * Rates & Macro (/macro): the Treasury curve and the economy behind it, plus the P6 regime product.
 *
 * Tabs (state in the URL: ?tab=, plus ?ids=&tr=&from= for the explorer):
 *  - DASH      GET  /api/macro/dashboard        (partial offline: DGS10, DGS2, VIXCLS)
 *  - CURVE     GET  /api/macro/curve            (full Treasury curve from FRED; 503 offline)
 *  - HISTORY   GET  /api/macro/curve/history    (503 offline)
 *  - RECESSION GET  /api/macro/recession        (503 offline)
 *  - REGIMES   P6   GET /api/artifacts/regime.hmm/latest (+ tables); descriptive Markov on
 *              GET /api/macro/regimes (offline OK: committed ETF bars + FRED fixtures)
 *  - POLICY    GET  /api/macro/taylor           (503 offline)
 *  - BONDS     POST /api/macro/bond on RUN      (offline OK from a yield or price)
 *  - EXPLORER  GET  /api/macro/series           (offline OK for DGS10, DGS2, VIXCLS)
 * A tab whose FRED series are unavailable reads INSUFFICIENT DATA with the server's reason and a
 * ruled list of what it computes; never placeholder numbers. Page-local code in ./macro/ (`mc-`).
 *
 * The page is an <Instrument> (src/instrument). The band above the tabs is the Treasury curve through time: the
 * par curve the Curve tab is set to (its date and comparison dates; the latest against 1M and 1Y by default) as
 * yield against maturity on a log axis, each maturity a point, tied to the 2-year and the 10-year by the spread
 * between them (./macro/model.ts). One selection (`?sel=DGS10`, a FRED series id, ./macro/sel.ts) is read by every
 * tab: a maturity picked on the curve lights its row in the Curve tab's change table and in the dashboard and
 * explorer tables, and the reading (./macro/MacroRail.tsx) says what it yields, how it changed and where it sits.
 */
import { useCallback, useMemo, useState } from "react";
import { Page, Tabs, useTabParam, type TabItem } from "../components";
import { fmtStamp } from "../design/stamp";
import { Instrument, Scope, useSelection, type Axis } from "../instrument";
import { ApiError } from "../lib/api";
import { fmtBps, fmtDate, fmtPctPoints } from "../lib/format";
import { useApiQuery } from "../lib/query";
import { BondsTab } from "./macro/BondsTab";
import { CurveTab, DEFAULT_COMPARE, useCurve } from "./macro/CurveTab";
import { DashboardTab } from "./macro/DashboardTab";
import { ExplorerTab } from "./macro/ExplorerTab";
import { tenorLabel } from "./macro/derive";
import { HistoryTab } from "./macro/HistoryTab";
import { MacroRail } from "./macro/MacroRail";
import { curveScope, lineLabel, tiedTo } from "./macro/model";
import { PolicyTab } from "./macro/PolicyTab";
import { RecessionTab } from "./macro/RecessionTab";
import { RegimesTab } from "./macro/RegimesTab";
import { MacroSelContext } from "./macro/sel";
import type { Dashboard } from "./macro/types";
import "./macro/macro.css";

type Tab = "dashboard" | "curve" | "history" | "recession" | "regimes" | "policy" | "bonds" | "explorer";
/** Tabs that need FRED series beyond the offline fixtures (full Treasury curve, USREC, PCE, GDP…). */
const LIVE_TABS: Tab[] = ["curve", "history", "recession", "policy"];

/** The link's value is a spread in percentage points; beside a tied maturity it is written in basis points. */
const tieFmt = (v: number) => fmtBps(v / 100, 0, { signed: true });

export default function Macro() {
  const [tab, setTab] = useTabParam<Tab>("tab", "dashboard");
  const health = useApiQuery<{ offline?: boolean }>("/health", undefined, { staleTime: Infinity });
  const dash = useApiQuery<Dashboard>("/macro/dashboard");
  const offline = !!health.data?.offline;

  // The curve the band draws is the one the Curve tab is set to, so the tab's table and the figure show one curve.
  const [curveDate, setCurveDate] = useState("");
  const [compare, setCompare] = useState<string[]>(DEFAULT_COMPARE);
  const curve = useCurve(curveDate || undefined, compare);
  const [sel, setSel] = useSelection();
  const scope = useMemo(() => curveScope(curve.data), [curve.data]);
  const peers = useMemo(() => tiedTo(scope, sel), [scope, sel]);
  const pick = useCallback((id: string) => setSel(id), [setSel]);
  const selCtx = useMemo(() => ({ sel, peers, pick }), [sel, peers, pick]);
  const xAxis = useMemo<Axis>(() => {
    const xs = scope.points.map((p) => p.x);
    // Room on the right for the label each comparison line carries at its long end.
    return { label: "maturity (log scale)", fmt: (v) => tenorLabel(v / 12), log: true, ticks: xs, domain: xs.length ? [Math.min(...xs) * 0.8, Math.max(...xs) * 1.9] : undefined };
  }, [scope]);
  const yAxis = useMemo<Axis>(() => ({ label: "par yield", fmt: (v) => fmtPctPoints(v, 2) }), []);
  const compared = (curve.data?.compare ?? []).filter((c) => !c.error && c.par);
  const curveError = curve.error instanceof ApiError ? curve.error.detail || curve.error.message : curve.error ? "the request failed" : null;

  const asOf = dash.data?.series
    .map((r) => r.date)
    .filter((d): d is string => !!d)
    .sort()
    .pop();

  const items: TabItem<Tab>[] = (
    [
      { id: "dashboard", label: "Dash" },
      { id: "curve", label: "Curve" },
      { id: "history", label: "History" },
      { id: "recession", label: "Recession" },
      { id: "regimes", label: "Regimes · P6" },
      { id: "policy", label: "Policy" },
      { id: "bonds", label: "Bonds" },
      { id: "explorer", label: "Explorer" },
    ] as { id: Tab; label: string }[]
  ).map((t) => ({ ...t, badge: offline && LIVE_TABS.includes(t.id) ? "OFFLINE" : undefined }));

  return (
    <Page
      title="Rates & Macro"
      docTitle="Rates & Macro"
      meta={
        asOf || offline ? (
          <>
            {asOf && <span>FRED · LAST OBS {fmtStamp(asOf)}</span>}
            {offline && <span>OFFLINE DATASET · DGS2 DGS10 VIXCLS ONLY</span>}
          </>
        ) : undefined
      }
    >
     <MacroSelContext.Provider value={selCtx}>
      <Instrument
        selected={sel != null}
        scope={
          <div className="mc-scope">
            <Scope
              ariaLabel="Treasury par yield against maturity, now and at the comparison dates; each maturity is tied to the 2-year and the 10-year by the spread between them"
              x={xAxis}
              y={yAxis}
              points={scope.points}
              lines={scope.lines}
              links={scope.links}
              linkFmt={tieFmt}
              sel={sel}
              onSelect={setSel}
              empty={curve.isLoading ? "Reading the Treasury curve…" : curveError ? `The Treasury curve is unavailable: ${curveError}` : "The curve response quotes no maturity to place."}
              legend={
                <>
                  {curve.data && <span>solid: par curve, {fmtDate(curve.data.date)}</span>}
                  {compared.length > 0 && <span>dashed: {compared.map((c) => `${lineLabel(c.label)}${c.date ? ` (${fmtDate(c.date)})` : ""}`).join(", ")}</span>}
                  <span>tie: the selection's spread to the 2Y and the 10Y</span>
                  <span>dashed tie: inverted</span>
                </>
              }
            />
          </div>
        }
        rail={<MacroRail sel={sel} curve={curve} dash={dash} pick={pick} />}
      >
      <div className="mc-tabbar">
        <Tabs items={items} value={tab} onChange={setTab} />
      </div>
      {tab === "dashboard" && <DashboardTab q={dash} />}
      {tab === "curve" && <CurveTab date={curveDate} setDate={setCurveDate} compare={compare} setCompare={setCompare} />}
      {tab === "history" && <HistoryTab />}
      {tab === "recession" && <RecessionTab />}
      {tab === "regimes" && <RegimesTab />}
      {tab === "policy" && <PolicyTab />}
      {tab === "bonds" && <BondsTab />}
      {tab === "explorer" && <ExplorerTab dashboard={dash.data} />}
      </Instrument>
     </MacroSelContext.Provider>
    </Page>
  );
}
