/**
 * Optimizer (/optimize): a universe into weights, and the walk-forward test of whether the
 * method would have worked.
 *
 * Data (all real, from quant/src/ohcamel_quant/api/routers/portfolio.py):
 *   GET  /api/portfolio/methods     method catalog
 *   POST /api/portfolio/optimize    weights + ex-ante diagnostics (+ BL posterior, HRP tree)
 *   POST /api/portfolio/frontier    constrained frontier, CML, assets, other methods
 *   POST /api/portfolio/covariance  estimator, clustered correlation, MP spectrum
 *   POST /api/portfolio/compare     walk-forward OOS comparison + Sharpe-difference tests
 * Light endpoints re-query as inputs change (debounced); the walk-forward backtest runs on
 * RUN. Deep link (from Portfolio):
 *   /optimize?tickers=SPY,TLT&weights=0.6,0.4&start=YYYY-MM-DD&end=YYYY-MM-DD&from=portfolio
 * Paper Tape: ruled cells, caps labels, mono numbers; narrative lives in Methodology behind
 * Note markers. Page-local components live in ./optimizer/ (CSS prefix `op-`).
 *
 * The page is an <Instrument> (src/instrument): the band's scope is risk against expected return (the frontier
 * as a line, every candidate portfolio and every asset as a point, a candidate tied to the assets it holds by
 * its weights) with the reading beside it (./optimizer/OptimizerRail.tsx); the setup rail, the method block and
 * the tabs are the ledger below. One selection (`?sel=pf.chosen`, `?sel=SPY`; ./optimizer/sel.ts) is read by
 * every table. The frontier and the current portfolio's evaluation are therefore asked for on every tab.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Page, Skeleton, Tabs, useTabParam } from "../components";
import { Absent } from "../design";
import { Instrument, Scope, ShapeKey, useSelection, type Axis } from "../instrument";
import { fmtDate, fmtNum, fmtPct, fmtSignedPct } from "../lib/format";
import { useDebounced } from "../lib/hooks";
import { usePortfolio, type Portfolio } from "../lib/portfolio";
import { useApiPost, useApiQuery } from "../lib/query";
import { AllocationTab } from "./optimizer/AllocationTab";
import { BlackLittermanTab } from "./optimizer/BlackLittermanTab";
import { CompareTab } from "./optimizer/CompareTab";
import {
  DEFAULTS,
  currentEvalBody,
  currentInUniverse,
  frontierBody,
  optimizeBody,
  parseDeepLink,
  type OptConfig,
} from "./optimizer/config";
import { CovarianceTab } from "./optimizer/CovarianceTab";
import { FrontierTab } from "./optimizer/FrontierTab";
import { roundWeight } from "./optimizer/derive";
import { MethodHeader, MethodParams, MethodPicker } from "./optimizer/MethodPicker";
import { assets as assetsOf, candidates, field, isCandidateId, litMethod, litTickers } from "./optimizer/model";
import { OptimizerRail, type RailTab } from "./optimizer/OptimizerRail";
import { OptSelContext, type OptSel } from "./optimizer/sel";
import { SetupRail } from "./optimizer/SetupRail";
import { OptProvider, isRfError, type OptCtx } from "./optimizer/shared";
import type {
  FrontierOut,
  MethodName,
  MethodsCatalog,
  OptimizeOut,
} from "./optimizer/types";
import "./optimizer/optimizer.css";

type Tab = "allocation" | "frontier" | "views" | "covariance" | "backtest";
const PORTFOLIO_SOURCE = "portfolio";

function portfolioWeights(p: Portfolio): Record<string, number> {
  const w: Record<string, number> = {};
  for (const h of p.holdings) w[h.ticker] = (w[h.ticker] ?? 0) + h.weight;
  return w;
}

function initialConfig(sp: URLSearchParams, p: Portfolio): OptConfig {
  const deep = parseDeepLink(sp);
  const isoParam = (k: string) => {
    const v = sp.get(k);
    return v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined;
  };
  const base = {
    ...DEFAULTS,
    start: isoParam("start") ?? p.start,
    end: isoParam("end") ?? p.end,
    benchmark: p.benchmark || "SPY",
  };
  if (deep) {
    const hasW = Object.keys(deep.weights).length > 0;
    return {
      ...base,
      tickers: deep.tickers,
      current: hasW ? deep.weights : {},
      currentSource: hasW ? "Portfolio Lab link" : PORTFOLIO_SOURCE,
    };
  }
  const tickers = [
    ...new Set(p.holdings.filter((h) => h.weight !== 0).map((h) => h.ticker)),
  ];
  return { ...base, tickers, current: {}, currentSource: PORTFOLIO_SOURCE };
}

export default function Optimizer() {
  const [sp, setSp] = useSearchParams();
  const { portfolio, setHoldings } = usePortfolio();
  const [raw, setRaw] = useState<OptConfig>(() => initialConfig(sp, portfolio));
  const [tab, setTab] = useTabParam<Tab>("tab", "allocation");
  const set = useCallback(
    (p: Partial<OptConfig>) => setRaw((c) => ({ ...c, ...p })),
    [],
  );

  // the deep-link has been adopted into state; drop it so a reload doesn't clobber edits
  useEffect(() => {
    if (sp.has("tickers") || sp.has("weights") || sp.has("start") || sp.has("end")) {
      setSp(
        (prev) => {
          const n = new URLSearchParams(prev);
          for (const k of ["tickers", "weights", "start", "end", "from"]) n.delete(k);
          return n;
        },
        { replace: true },
      );
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // "current" follows the live portfolio unless it came from a deep-link
  const pw = useMemo(() => portfolioWeights(portfolio), [portfolio]);
  const cfg = useMemo<OptConfig>(
    () =>
      raw.currentSource === PORTFOLIO_SOURCE
        ? { ...raw, current: pw, currentSource: portfolio.name }
        : raw,
    [raw, pw, portfolio.name],
  );

  const catalog = useApiQuery<MethodsCatalog>("/portfolio/methods", undefined, {
    staleTime: Infinity,
  });
  const health = useApiQuery<{ offline?: boolean }>("/health", undefined, {
    staleTime: Infinity,
  });
  const ready = cfg.tickers.length >= 2;

  const optBody = useDebounced(
    useMemo(() => optimizeBody(cfg), [cfg]),
    350,
  );
  const opt = useApiPost<OptimizeOut>("/portfolio/optimize", optBody, {
    enabled: ready,
  });
  const frBody = useDebounced(
    useMemo(() => frontierBody(cfg), [cfg]),
    350,
  );
  const frontier = useApiPost<FrontierOut>("/portfolio/frontier", frBody, {
    enabled: ready,
  });
  const curBody = useDebounced(
    useMemo(() => currentEvalBody(cfg), [cfg]),
    350,
  );
  const currentEval = useApiPost<OptimizeOut>("/portfolio/optimize", curBody, {
    enabled: ready && !!curBody,
  });

  const spec = catalog.data?.methods.find((m) => m.name === cfg.method);
  const rfMissing =
    isRfError(opt.error) ||
    isRfError(frontier.error) ||
    (opt.data?.risk_free.source === null && cfg.rfMode === "market");

  const applied = useMemo(() => {
    const w = opt.data?.result.weights;
    if (!w) return false;
    const live = Object.entries(w).filter(([, v]) => Math.abs(v) > 1e-4);
    return (
      live.length === portfolio.holdings.length &&
      live.every(([k, v]) => Math.abs((pw[k] ?? NaN) - v) < 1e-4)
    );
  }, [opt.data, portfolio.holdings.length, pw]);

  const apply = useCallback(
    (d: OptimizeOut) => {
      const hs = Object.entries(d.result.weights)
        .filter(([, v]) => Math.abs(v) > 1e-4)
        .map(([ticker, weight]) => ({ ticker, weight: roundWeight(weight) }));
      setHoldings(hs);
      set({ currentSource: PORTFOLIO_SOURCE, current: {} });
    },
    [setHoldings, set],
  );

  const adoptPortfolio = useCallback(() => {
    const tickers = [
      ...new Set(
        portfolio.holdings.filter((h) => h.weight !== 0).map((h) => h.ticker),
      ),
    ];
    set({
      tickers,
      currentSource: PORTFOLIO_SOURCE,
      current: {},
      start: portfolio.start,
      end: portfolio.end,
      benchmark: portfolio.benchmark || "SPY",
    });
  }, [portfolio, set]);

  const ctx = useMemo<OptCtx>(
    () => ({ cfg, set, catalog: catalog.data, spec, rfMissing }),
    [cfg, set, catalog.data, spec, rfMissing],
  );
  const u = opt.data?.universe;

  // The selection and the scope. A response is only read while its request is current and did not fail.
  const [sel, setSel] = useSelection();
  const optData = ready && !opt.isError ? opt.data : undefined;
  const frData = ready && !frontier.isError ? frontier.data : undefined;
  const curData = ready && curBody && !currentEval.isError ? currentEval.data : undefined;
  const cands = useMemo(() => candidates({ opt: optData, frontier: frData, current: curData }), [optData, frData, curData]);
  const universeAssets = useMemo(() => assetsOf({ opt: optData, frontier: frData }), [optData, frData]);
  const scope = useMemo(() => field(cands, universeAssets, frData), [cands, universeAssets, frData]);
  const pick = useCallback((id: string) => setSel(id), [setSel]);
  const selCtx = useMemo<OptSel>(
    () => ({ sel, candidate: cands.find((c) => c.id === sel) ?? null, tickers: litTickers(sel, cands), method: litMethod(sel, cands), candidates: cands, pick }),
    [sel, cands, pick],
  );
  const xAxis = useMemo<Axis>(() => ({ label: "volatility, annual, ex-ante", fmt: (v) => fmtPct(v, 0) }), []);
  const yAxis = useMemo<Axis>(() => ({ label: "expected return, annual", fmt: (v) => fmtSignedPct(v, 0) }), []);
  const linkFmt = useCallback((v: number) => fmtPct(v, 0), []);
  const curW = useMemo(() => currentInUniverse(cfg), [cfg]);
  const openTab = useCallback((t: RailTab) => setTab(t), [setTab]);
  const setMethod = useCallback((method: MethodName) => set({ method }), [set]);
  const optState = !ready
    ? "The universe is too small to optimise. Add tickers under Universe in the setup below, or use the portfolio."
    : isRfError(opt.error)
      ? "The risk-free rate is unavailable, and nothing is computed on an assumed rate. Set one by hand under Estimation in the setup below."
      : opt.isError
        ? `The optimiser did not return a result: ${opt.error.message}`
        : opt.isLoading
          ? "Solving the allocation…"
          : undefined;
  const frontierState = !ready ? undefined : frontier.isError ? `The frontier and the other methods could not be solved: ${frontier.error.message}` : frontier.isLoading ? "The frontier and the other methods are still being solved." : undefined;
  const selIsCandidate = isCandidateId(sel);

  const tabs = [
    { id: "allocation" as const, label: "Allocation" },
    { id: "frontier" as const, label: "Frontier" },
    { id: "views" as const, label: "Views · BL", badge: cfg.returns === "black_litterman" ? String(cfg.views.length) : undefined },
    { id: "covariance" as const, label: "Covariance" },
    { id: "backtest" as const, label: "Backtest · 1/N" },
  ];

  return (
    <OptProvider value={ctx}>
      <Page
        title="Optimizer"
        meta={
          <>
            {health.data?.offline && <span title="Offline mode: committed daily data only (9 ETFs, 2016–2026, a few FRED series)">OFFLINE DATASET</span>}
            {u && (
              <span className="num">
                {u.tickers.length} ASSETS · {fmtNum(u.observations, 0)} DAYS · {fmtDate(u.start)} – {fmtDate(u.end)}
              </span>
            )}
            {opt.isFetching && !opt.isLoading && <span className="op-updating num">UPDATING</span>}
          </>
        }
      >
       <OptSelContext.Provider value={selCtx}>
        <Instrument
          selected={sel != null}
          scope={
            <Scope
              ariaLabel="Expected return against volatility: the efficient frontier, each candidate portfolio and each asset"
              x={xAxis}
              y={yAxis}
              points={scope.points}
              links={scope.links}
              lines={scope.lines}
              linkFmt={linkFmt}
              sel={sel}
              onSelect={setSel}
              empty={optState ?? "No portfolio or asset has both an expected return and a volatility to place."}
              legend={
                <>
                  <span><ShapeKey shape="square" />chosen</span>
                  <span><ShapeKey shape="diamond" />current</span>
                  <span><ShapeKey shape="tri" />frontier point</span>
                  <span><ShapeKey shape="circle" />method, asset (dim)</span>
                  <span>line: {sel == null ? "frontier; dashed, capital market line" : selIsCandidate ? "a weight it holds" : "a portfolio that holds it"}</span>
                  {frontierState && <span>{frontier.isError ? "frontier unavailable" : "solving the frontier…"}</span>}
                </>
              }
            />
          }
          rail={
            <OptimizerRail
              sel={sel}
              cands={cands}
              assets={universeAssets}
              opt={optData}
              frontier={frData}
              current={curW}
              currentSource={cfg.currentSource}
              state={optState}
              frontierState={frontierState}
              pick={pick}
              openTab={openTab}
              setMethod={setMethod}
              activeMethod={cfg.method}
            />
          }
        >
        <div className="op-layout">
          <SetupRail cfg={cfg} set={set} portfolioName={portfolio.name} onUsePortfolio={adoptPortfolio} anchor={u?.end} />

          <div className="op-main">
            <section className="op-method-block" aria-labelledby="op-method-title">
              <header className="oc-panel-head">
                <h2 id="op-method-title" className="oc-panel-title">
                  Method
                </h2>
                <div className="oc-panel-meta">
                  <span className="num">{catalog.data ? `${catalog.data.methods.length} METHODS` : ""}</span>
                </div>
              </header>
              {catalog.isLoading ? (
                <Skeleton height={260} />
              ) : catalog.data ? (
                <MethodPicker methods={catalog.data.methods} cfg={cfg} set={set} rfMissing={rfMissing} />
              ) : (
                <Absent reason="CATALOG UNAVAILABLE" source="GET /api/portfolio/methods" />
              )}
              {spec && (
                <div className="op-method-foot">
                  <MethodHeader spec={spec} />
                  <MethodParams cfg={cfg} set={set} />
                </div>
              )}
            </section>

            <div className="op-tabs">
              <Tabs<Tab> items={tabs} value={tab} onChange={setTab} />
            </div>

            {!ready ? (
              <div className="op-empty-universe">
                <Absent reason="UNIVERSE < 2 ASSETS" source="ADD TICKERS · OR USE PORT" />
                <button type="button" className="btn btn-sm" onClick={adoptPortfolio}>
                  USE PORT
                </button>
              </div>
            ) : (
              <>
                {tab === "allocation" && <AllocationTab q={opt} onApply={apply} applied={applied} />}
                {tab === "frontier" && <FrontierTab q={frontier} opt={opt} current={curBody ? currentEval : null} />}
                {tab === "views" && <BlackLittermanTab q={opt} />}
                {tab === "covariance" && <CovarianceTab enabled={tab === "covariance"} />}
                {/* kept mounted so a finished backtest survives tab switches */}
                <div hidden={tab !== "backtest"}>
                  <CompareTab enabled={tab === "backtest"} />
                </div>
              </>
            )}
          </div>
        </div>
        </Instrument>
       </OptSelContext.Provider>
      </Page>
    </OptProvider>
  );
}
