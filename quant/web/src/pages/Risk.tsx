/**
 * Risk (/risk): the Monte Carlo atlas (P1, risk.mc_atlas) over the reference books, then the
 * active portfolio's VaR/ES across nine models, Euler split, backtests and GARCH.
 * `/risk?alpha=0.99&h=10` (the command line's PORT RISK) seeds the confidence and horizon.
 * The portfolio analytics run on a committed copy of the portfolio (RUN in the strip).
 * Page-local code in ./risk/; shared portfolio pieces (strip, KV, ShareRows) in ./portfolio/.
 *
 * The page is an <Instrument> (src/instrument). Its scope is the committed portfolio's loss picture: the daily
 * returns as a histogram with each model's VaR as a rule (./risk/LossScope.tsx). With no portfolio committed, or
 * no summary to read, it falls back to the nightly atlas: each reference book at its FHS VaR against its t-copula
 * VaR. One selection (`?sel=gjr_garch`, `?sel=book:core`; ./risk/sel.ts) is read by every cell, and the reading
 * (./risk/RiskRail.tsx) says what the selected model or book is and did. Everything the page showed is the ledger.
 */
import { useCallback, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Page, Section } from "../components";
import { Absent } from "../design";
import { Instrument, Scope, ShapeKey, useSelection, type Axis } from "../instrument";
import { KINDS, absentLabel, manifestOf, useArtifact, useArtifactTable } from "../lib/artifacts";
import { fmtNum, fmtPct } from "../lib/format";
import { usePortfolio } from "../lib/portfolio";
import { useApiPost, useApiQuery } from "../lib/query";
import type { PortfolioIn } from "../lib/types";
import { modelLabel } from "./portfolio/info";
import { PortfolioStrip } from "./portfolio/PortfolioStrip";
import type { BacktestOut, RiskSummaryOut } from "./portfolio/types";
import { Atlas } from "./risk/AtlasCells";
import { atlasBooks, atlasRows } from "./risk/atlas";
import { LossScope } from "./risk/LossScope";
import { atlasField, bookOf, lossFigure } from "./risk/model";
import { RiskRail, type AtlasState } from "./risk/RiskRail";
import { RiskSections } from "./risk/RiskSections";
import { riskSeed, type SeedAlpha, type SeedHorizon } from "./risk/seed";
import { RiskSelContext, type RiskSel } from "./risk/sel";
import "./portfolio/portfolio.css";

export default function Risk() {
  const { request } = usePortfolio();
  const [params] = useSearchParams();
  const seed = riskSeed(params);
  const [committed, setCommitted] = useState<PortfolioIn>(request);
  const dirty = useMemo(() => JSON.stringify(request) !== JSON.stringify(committed), [request, committed]);
  const run = useCallback(() => setCommitted(request), [request]);
  const health = useApiQuery<{ offline?: boolean }>("/health", undefined, { staleTime: Infinity });

  return (
    <Page
      title="Risk"
      meta={
        <>
          <span>VAR {Number(seed.alpha) * 100}</span>
          <span>{seed.h}D</span>
          {health.data?.offline && <span>OFFLINE DATASET</span>}
        </>
      }
      actions={
        <Link to="/portfolio" className="oc-go">
          PORT →
        </Link>
      }
    >
      {/* Keyed on the seed: a new /risk?alpha=&h= link reseeds every control, as it did before. */}
      <RiskBody key={`${seed.alpha}-${seed.h}`} committed={committed} dirty={dirty} run={run} seedAlpha={seed.alpha} seedH={seed.h} />
    </Page>
  );
}

const pct0 = (v: number) => fmtPct(v, 0);
const pct1 = (v: number) => fmtPct(v, 1);
const share = (v: number) => fmtPct(v, v < 0.01 ? 1 : 0);
const ruleLabel = (model: string) => modelLabel(model).toUpperCase();

function RiskBody({ committed, dirty, run, seedAlpha, seedH }: { committed: PortfolioIn; dirty: boolean; run: () => void; seedAlpha: SeedAlpha; seedH: SeedHorizon }) {
  const [sel, setSel] = useSelection();
  const empty = committed.holdings.length === 0;

  // The controls the scope and the cells must agree on, seeded from the link and free after that.
  const [alpha, setAlpha] = useState<SeedAlpha>(seedAlpha);
  const [horizon, setHorizon] = useState<SeedHorizon>(seedH);
  const [atlasAlpha, setAtlasAlpha] = useState<SeedAlpha>(seedAlpha);
  const [atlasH, setAtlasH] = useState<SeedHorizon>(seedH);
  const [backtest, setBacktest] = useState<BacktestOut | undefined>(undefined);

  // The same request the Models cells make (./risk/RiskSections.tsx), so the cache is shared and nothing is fetched twice.
  const body = useMemo(() => ({ ...committed, alphas: [0.99, 0.95], horizon: Number(horizon) }), [committed, horizon]);
  const summary = useApiPost<RiskSummaryOut>("/risk/summary", body, { enabled: !empty });
  const d = empty || summary.isError ? undefined : summary.data;

  // The atlas, with the keys its own cells use.
  const art = useArtifact(KINDS.atlas);
  const manifest = useMemo(() => manifestOf(art.data), [art.data]);
  const hasTable = !!manifest && (!manifest.tables || manifest.tables.includes("summary"));
  const table = useArtifactTable(KINDS.atlas, manifest?.id, "summary", hasTable);
  const rows = useMemo(() => atlasRows(table.data), [table.data]);
  const books = useMemo(() => (rows ? atlasBooks(rows, Number(atlasAlpha), Number(atlasH)) : []), [rows, atlasAlpha, atlasH]);
  const atlas = useMemo<AtlasState>(
    () => ({
      manifest,
      books,
      alpha: Number(atlasAlpha),
      h: Number(atlasH),
      paths: rows?.find((r) => r.nPaths != null)?.nPaths ?? null,
      loading: art.isLoading || (hasTable && table.isLoading),
      absent: art.isError ? (absentLabel(art.error) ?? "the read failed") : art.data !== undefined && !manifest ? "no manifest" : manifest && !hasTable ? "it has no summary table" : table.isError ? "its summary table is unavailable" : table.data !== undefined && !rows ? "its summary table has an unknown shape" : null,
    }),
    [manifest, books, atlasAlpha, atlasH, rows, art.isLoading, art.isError, art.error, art.data, hasTable, table.isLoading, table.isError, table.data],
  );

  const mode: "portfolio" | "atlas" = empty || summary.isError ? "atlas" : "portfolio";
  const figure = useMemo(() => lossFigure(d, Number(alpha)), [d, alpha]);
  const points = useMemo(() => atlasField(books), [books]);
  const xAtlas = useMemo<Axis>(() => ({ label: "filtered historical simulation VaR, share of book", fmt: pct1 }), []);
  const yAtlas = useMemo<Axis>(() => ({ label: "Student-t copula VaR", fmt: pct1 }), []);
  const nameOf = useCallback(
    (model: string) => {
      const r = figure.rules.find((x) => x.id === model);
      return `${modelLabel(model)}${r ? `, VaR ${fmtPct(r.var, 2)}` : ""}`;
    },
    [figure],
  );

  const pick = useCallback((id: string) => setSel(id), [setSel]);
  const ctx = useMemo<RiskSel>(
    () => ({
      sel,
      pick,
      models: { alpha, h: horizon, setAlpha, setH: setHorizon },
      atlas: { alpha: atlasAlpha, h: atlasH, setAlpha: setAtlasAlpha, setH: setAtlasH },
      reportBacktest: setBacktest,
    }),
    [sel, pick, alpha, horizon, atlasAlpha, atlasH],
  );

  const level = fmtNum(Number(alpha) * 100, 0);
  const oneDay = horizon === "1";
  const onModel = sel != null && bookOf(sel) == null && figure.rules.some((r) => r.id === sel);

  return (
    <RiskSelContext.Provider value={ctx}>
      <Instrument
        selected={sel != null}
        scope={
          mode === "portfolio" ? (
            <LossScope
              ariaLabel={`The committed portfolio's daily returns as a histogram, with each model's ${horizon}-day VaR at ${level} percent as a rule`}
              figure={figure}
              xLabel={oneDay ? "daily return" : `daily return (bars) · ${horizon}-day loss (rules)`}
              xFmt={pct0}
              yLabel="share of days (log scale)"
              yFmt={share}
              labelOf={ruleLabel}
              nameOf={nameOf}
              tail={oneDay}
              sel={sel}
              onSelect={setSel}
              empty={summary.isLoading ? "Computing the portfolio's risk…" : "The summary carries no return histogram to draw."}
              legend={
                <>
                  <span>bars: daily returns</span>
                  <span>line: normal fit{figure.student.length > 1 ? " · dashed: Student-t fit" : ""}</span>
                  <span>
                    rule: a model's VaR {level} · {horizon}D
                  </span>
                  {onModel && <span>dashed rule: its ES</span>}
                  {onModel && oneDay && <span className="neg">days that lost more</span>}
                </>
              }
            />
          ) : (
            <Scope
              ariaLabel={`Each reference book's Student-t copula VaR against its filtered historical simulation VaR, ${fmtNum(Number(atlasAlpha) * 100, 0)} percent over ${atlasH} days`}
              x={xAtlas}
              y={yAtlas}
              points={points}
              sel={sel}
              onSelect={setSel}
              empty={atlas.loading ? "Reading the atlas…" : atlas.absent ? `The atlas cannot be read: ${atlas.absent.toLowerCase()}.` : "No book has both a simulated and a copula VaR at this level to place."}
              legend={
                <>
                  <span>
                    <ShapeKey shape="square" />
                    reference book
                  </span>
                  <span>
                    atlas VaR {fmtNum(Number(atlasAlpha) * 100, 0)} · {atlasH}D
                  </span>
                </>
              }
            />
          )
        }
        rail={
          <RiskRail
            sel={sel}
            mode={mode}
            empty={empty}
            summary={d}
            summaryLoading={summary.isLoading}
            summaryError={!empty && summary.isError ? summary.error.message : null}
            alpha={Number(alpha)}
            horizon={Number(horizon)}
            backtest={empty ? undefined : backtest}
            atlas={atlas}
          />
        }
      >
        <Section title="Atlas · P1">
          <Atlas seedAlpha={seedAlpha} seedH={seedH} />
        </Section>
        <PortfolioStrip dirty={dirty} onRun={run} />
        {empty ? <Absent reason="NO HOLDINGS" source="EDIT · ADD HOLDINGS · RUN" /> : <RiskSections req={committed} alpha={seedAlpha} horizon={seedH} />}
      </Instrument>
    </RiskSelContext.Provider>
  );
}
