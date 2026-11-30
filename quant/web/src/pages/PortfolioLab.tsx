/**
 * Portfolio (/portfolio): the active portfolio (usePortfolio) as a ruled strip with the shared
 * <PortfolioBuilder/> below it. The tabs analyse a *committed* copy; RUN commits the current one
 * (the first render commits immediately).
 *
 * The page is an <Instrument> (src/instrument): a pinned band with one <Scope>, every holding at its weight against
 * its share of the portfolio's 99% VaR (POST /risk/decomposition, the request the Optimize tab makes), tied by
 * correlation, and the reading beside it (./portfolio/PortfolioRail.tsx). One selection (`?sel=QQQ`) is read by the
 * strip and by every holdings table in the tabs. The band stays as the tabs change.
 *
 * Tabs (URL ?tab=): OVERVIEW · FACTORS · STRESS · COV (the P3 covariance league, an artifact)
 * · OPTIMIZE. Risk has its own route, /risk; the old ?tab=risk bookmark redirects there.
 * Page-local code lives in ./portfolio/ (CSS prefix `pl-`).
 */
import { useCallback, useMemo, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { Page, Tabs, useTabParam } from "../components";
import { Absent } from "../design";
import { Instrument, Scope, ShapeKey, useSelection, type Axis } from "../instrument";
import { fmtNum, fmtPct } from "../lib/format";
import { usePortfolio } from "../lib/portfolio";
import { useApiPost, useApiQuery } from "../lib/query";
import type { PortfolioIn } from "../lib/types";
import { CovLeague } from "./portfolio/CovLeague";
import { FactorsTab } from "./portfolio/FactorsTab";
import { OptimizeTab } from "./portfolio/OptimizeTab";
import { OverviewTab } from "./portfolio/OverviewTab";
import { PortfolioRail } from "./portfolio/PortfolioRail";
import { PortfolioStrip } from "./portfolio/PortfolioStrip";
import { StressTab } from "./portfolio/StressTab";
import { PEER, correlationsOf, field, tiedTo } from "./portfolio/model";
import { decompositionBody, overviewBody, useOverviewSettings } from "./portfolio/overview";
import { PortfolioSelContext } from "./portfolio/sel";
import type { DecompositionOut, PerformanceOut } from "./portfolio/types";
import "./portfolio/portfolio.css";

type Tab = "overview" | "factors" | "stress" | "cov" | "optimize";
const TABS: { id: Tab; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "factors", label: "Factors" },
  { id: "stress", label: "Stress" },
  { id: "cov", label: "Cov" },
  { id: "optimize", label: "Optimize" },
];

export default function PortfolioLab() {
  const { request } = usePortfolio();
  const [tab, setTab] = useTabParam<Tab | "risk">("tab", "overview");
  const [committed, setCommitted] = useState<PortfolioIn>(request);
  const dirty = useMemo(() => JSON.stringify(request) !== JSON.stringify(committed), [request, committed]);
  const run = useCallback(() => setCommitted(request), [request]);
  const health = useApiQuery<{ offline?: boolean }>("/health", undefined, { staleTime: Infinity });
  const empty = committed.holdings.length === 0;
  const active = TABS.some((t) => t.id === tab) ? (tab as Tab) : "overview";

  // The figure and the reading: the decomposition (the Optimize tab's request, so one fetch serves both) and the
  // tear sheet under the Overview tab's own controls, which the page holds so the reading matches the tab.
  const [sel, setSel] = useSelection();
  const settings = useOverviewSettings();
  const decompBody = useMemo(() => decompositionBody(committed), [committed]);
  const perfBody = useMemo(() => overviewBody(committed, settings), [committed, settings]);
  const decomp = useApiPost<DecompositionOut>("/risk/decomposition", decompBody, { enabled: !empty });
  const perf = useApiPost<PerformanceOut>("/performance/analyze", perfBody, { enabled: !empty });
  const d = empty ? undefined : decomp.data;
  const scope = useMemo(() => field(d), [d]);
  const corr = useMemo(() => correlationsOf(d?.correlation), [d]);
  const peers = useMemo(() => tiedTo(corr, sel), [corr, sel]);
  const pick = useCallback((t: string) => setSel(t), [setSel]);
  const selCtx = useMemo(() => ({ sel, peers, pick }), [sel, peers, pick]);
  const level = d ? fmtNum(d.alpha * 100, 0) : null;
  const xAxis = useMemo<Axis>(() => ({ label: "weight in the portfolio", fmt: (v) => fmtPct(v, 0), zero: true }), []);
  const yAxis = useMemo<Axis>(() => ({ label: level ? `share of the portfolio's ${level}% VaR` : "share of the portfolio's VaR", fmt: (v) => fmtPct(v, 0), zero: true }), [level]);
  const held = sel != null && scope.points.some((p) => p.id === sel);

  if (tab === "risk") return <Navigate to="/risk" replace />;
  return (
    <Page
      title="Portfolio"
      meta={health.data?.offline ? <span>OFFLINE DATASET</span> : undefined}
      actions={
        <Link to="/risk" className="oc-go">
          RISK →
        </Link>
      }
    >
     <PortfolioSelContext.Provider value={selCtx}>
      <Instrument
        selected={sel != null}
        scope={
          <Scope
            ariaLabel="Each holding's share of the portfolio's VaR against its weight, tied by correlation"
            x={xAxis}
            y={yAxis}
            points={scope.points}
            links={scope.links}
            lines={scope.lines}
            loom={PEER}
            linkFmt={(v) => fmtNum(Math.abs(v) < 0.005 ? 0 : v, 2)}
            sel={sel}
            onSelect={setSel}
            empty={empty ? "No holdings to place." : decomp.isLoading ? "Reading the portfolio…" : decomp.error ? `The risk decomposition could not be read: ${decomp.error.message}` : "No holding has both a weight and a share of risk to place."}
            legend={
              <>
                <span><ShapeKey shape="circle" />long</span>
                {scope.points.some((p) => p.shape === "diamond") && <span><ShapeKey shape="diamond" />short</span>}
                <span>above the dashed line: more risk than weight</span>
                <span>line: correlation {held ? `with ${sel}` : `at least ${fmtNum(PEER, 1)}`}</span>
                {scope.links.some((l) => l.v < 0) && <span>dashed tie: negative</span>}
              </>
            }
          />
        }
        rail={<PortfolioRail sel={sel} empty={empty} decomposition={decomp} performance={perf} corr={corr} pick={pick} stale={dirty} />}
      >
      <PortfolioStrip dirty={dirty} onRun={run} sel={sel} peers={peers} onPick={pick} />

      <div className="pl-tabs pl-tabs-under">
        <Tabs items={TABS} value={active} onChange={setTab} />
      </div>

      {active === "cov" ? (
        <CovLeague />
      ) : empty ? (
        <Absent reason="NO HOLDINGS" source="EDIT · ADD HOLDINGS · RUN" />
      ) : (
        <div className="pl-tab-body" key={active}>
          {active === "overview" && <OverviewTab req={committed} settings={settings} />}
          {active === "factors" && <FactorsTab req={committed} />}
          {active === "stress" && <StressTab req={committed} />}
          {active === "optimize" && <OptimizeTab req={committed} />}
        </div>
      )}
      </Instrument>
     </PortfolioSelContext.Provider>
    </Page>
  );
}
