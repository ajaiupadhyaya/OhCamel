/**
 * Company (/company/:ticker) — fundamentals from SEC EDGAR XBRL filings.
 *
 * Data (online only; offline the server answers 503 and the page reads INSUFFICIENT DATA with the
 * server's reason and a ruled list of what it computes — never placeholder numbers):
 *   GET  /api/fundamentals/{t}/profile      identity, price, cap, EV, multiples, beta, 52W range
 *   GET  /api/fundamentals/{t}/statements   ?period=annual|quarterly|ttm (+ YoY growth)
 *   GET  /api/fundamentals/{t}/ratios       annual + rolling-TTM ratio history, CAGRs
 *   GET  /api/fundamentals/{t}/scores       Piotroski, Altman Z/Z'', Beneish, Sloan, Ohlson
 *   POST /api/fundamentals/{t}/dcf          two-stage FCFF DCF, sensitivity, reverse DCF
 *   GET  /api/market/history/{t}            price cell (offline OK for committed tickers)
 * Nothing on this page is computed in the browser except display transforms. Page-local code
 * in ./company/ (`co-`).
 *
 * The page is an <Instrument> (src/instrument): the band's scope is the company through time, one
 * line per measure the ratios response reports on a percentage scale (revenue growth, the margins,
 * ROIC; ./company/model.ts) against its fiscal periods, and the reading beside it
 * (./company/CompanyRail.tsx). One selection (`?sel=operating_margin`) lights that line, its name
 * in the legend and its row in the Ratios tab's MEASURES cell. `/company` with no ticker keeps the
 * search and suggestions and has no band.
 */
import { useCallback, useMemo } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Page, Tabs, TickerInput, useTabParam, type TabItem } from "../components";
import { Instrument, Scope, useSelection, type Axis } from "../instrument";
import { DataUnavailableError } from "../lib/api";
import { fmtDate, fmtNum, fmtPct } from "../lib/format";
import { useApiQuery } from "../lib/query";
import { CompanyRail, MeasureKeys } from "./company/CompanyRail";
import { DcfTab } from "./company/DcfTab";
import { Landing, SuggestRow } from "./company/Landing";
import { PriceHistory, ProfileDetails, ProfileSnapshot } from "./company/ProfileSection";
import { QualityTab } from "./company/QualityTab";
import { RatiosTab } from "./company/RatiosTab";
import { StatementsTab } from "./company/StatementsTab";
import { frameOf, isMeasure, scopeLines, scoreFacts, tracks, type Basis } from "./company/model";
import { LiveOnly, periodLabel, useProfile, useRatios, useScores } from "./company/shared";
import "./company/company.css";

type Tab = "statements" | "ratios" | "quality" | "dcf";
const TABS: TabItem<Tab>[] = [
  { id: "statements", label: "Statements" },
  { id: "ratios", label: "Ratios" },
  { id: "quality", label: "Scores" },
  { id: "dcf", label: "DCF" },
];

/** What the page computes when filings are available (shown in place of it when they are not). */
export const COMPUTES: { k: string; note: string }[] = [
  { k: "STATEMENTS · IS BS CF · 10Y · YOY", note: "statements" },
  { k: "RATIOS · MARGINS ROIC LEVERAGE DUPONT CAGR", note: "ratios" },
  { k: "PIOTROSKI F · 9 TESTS", note: "piotroski" },
  { k: "ALTMAN Z · Z″ · ZONES", note: "altman" },
  { k: "BENEISH M · 8 INDICES", note: "beneish" },
  { k: "SLOAN ACCRUALS · OHLSON O", note: "accruals-ohlson" },
  { k: "DCF · FCFF TWO-STAGE · SENSITIVITY", note: "dcf" },
  { k: "REVERSE DCF · IMPLIED GROWTH", note: "reverse-dcf" },
];

export default function Company() {
  const { ticker: raw = "" } = useParams();
  const t = raw.trim().toUpperCase();
  if (!t) return <Landing />;
  return <CompanyView key={t} ticker={t} />;
}

function CompanyView({ ticker }: { ticker: string }) {
  const nav = useNavigate();
  const [tab, setTab] = useTabParam<Tab>("tab", "statements");
  const profile = useProfile(ticker);
  const health = useApiQuery<{ offline?: boolean }>("/health", undefined, { staleTime: Infinity });
  const p = profile.data;
  const offline = !!health.data?.offline;
  const unavailable = profile.error instanceof DataUnavailableError;

  // The band: the ratios' history as lines, and the one selected measure. The basis follows the Ratios tab's control.
  const [askedBasis] = useTabParam<Basis>("basis", "annual");
  const ratios = useRatios(ticker);
  const scores = useScores(ticker);
  const [rawSel, setSel] = useSelection();
  const read = useMemo(() => frameOf(ratios.data, askedBasis), [ratios.data, askedBasis]);
  const basis: Basis = read?.basis ?? "annual";
  const ts = useMemo(() => tracks(read?.frame), [read]);
  const selected = useMemo(() => ts.find((x) => x.key === rawSel), [ts, rawSel]);
  const sel = selected ? selected.key : null;
  const lines = useMemo(() => scopeLines(ts, sel), [ts, sel]);
  const facts = useMemo(() => scoreFacts(scores.data), [scores.data]);
  const pick = useCallback((key: string) => setSel(key), [setSel]);
  const select = useCallback((id: string | null) => setSel(id != null && !isMeasure(id) ? null : id), [setSel]);
  const xAxis = useMemo<Axis>(() => {
    const index = (read?.frame.index ?? []) as string[];
    return { label: basis === "ttm" ? "twelve months to each quarter end" : "fiscal year", fmt: (v) => (Number.isInteger(v) && index[v] ? periodLabel(index[v], basis) : "") };
  }, [read, basis]);
  const yAxis = useMemo<Axis>(() => ({ label: "% of revenue (ROIC: of capital)", fmt: (v) => fmtPct(v, 0), zero: true }), []);

  return (
    <Page
      eyebrow={p?.name ? p.name.toUpperCase() : "SEC EDGAR"}
      title={<span className="num co-symbol">{ticker}</span>}
      docTitle={`${ticker} · Company`}
      meta={
        <>
          {p && (
            <>
              <span>
                PRICE <b className="num">${fmtNum(p.price, 2)}</b>
              </span>
              {p.price_as_of && <span>AS OF {fmtDate(p.price_as_of, "short-year").toUpperCase()}</span>}
              <span>FY END {fmtDate(p.latest_fiscal_year_end, "short-year").toUpperCase()}</span>
              {p.cik && <span>CIK {p.cik}</span>}
            </>
          )}
          {offline && <span>OFFLINE DATASET · NO SEC FILINGS</span>}
        </>
      }
      actions={
        <div className="co-head-actions">
          <TickerInput placeholder="TICKER" onSelect={(t) => nav(`/company/${encodeURIComponent(t)}`)} className="co-head-search" />
          <Link className="btn btn-sm" to={`/ticker/${encodeURIComponent(ticker)}`}>
            GP
          </Link>
          <Link className="btn btn-sm" to={`/options?ticker=${encodeURIComponent(ticker)}`}>
            VOL
          </Link>
        </div>
      }
    >
     <Instrument
      selected={sel != null}
      scope={
        <Scope
          ariaLabel={`${ticker} revenue growth, margins and return on invested capital by ${basis === "ttm" ? "trailing twelve-month window" : "fiscal year"}`}
          x={xAxis}
          y={yAxis}
          lines={lines}
          sel={sel}
          onSelect={select}
          empty={ratios.isLoading ? "Reading the filings…" : ratios.isError ? "The filings could not be read, so there is no history to draw." : "Fewer than two periods report these measures, so there is no line to draw."}
          legend={<MeasureKeys tracks={ts.filter((x) => x.pts.length > 1)} sel={sel} pick={pick} />}
        />
      }
      rail={<CompanyRail ticker={ticker} profile={p} ratios={ratios.data} scores={facts} basis={basis} tracks={ts} selected={selected} tab={tab} loading={ratios.isLoading || profile.isLoading} error={ratios.error ?? profile.error} pick={pick} />}
     >
      {unavailable ? (
        <div className="grid-2">
          <LiveOnly title={`FUNDAMENTALS · ${ticker} · SEC EDGAR`} error={profile.error} items={COMPUTES} source={`/api/fundamentals/${ticker}/profile`} />
          <PriceHistory ticker={ticker} />
        </div>
      ) : (
        <>
          <ProfileSnapshot q={profile} />
          <div className="grid-3">
            <div className="span-2">
              <PriceHistory ticker={ticker} />
            </div>
            <ProfileDetails q={profile} />
          </div>
          <div className="co-tabbar">
            <Tabs items={TABS} value={tab} onChange={setTab} />
          </div>
          {tab === "statements" && <StatementsTab ticker={ticker} />}
          {tab === "ratios" && <RatiosTab ticker={ticker} />}
          {tab === "quality" && <QualityTab ticker={ticker} />}
          {tab === "dcf" && <DcfTab ticker={ticker} />}
        </>
      )}
      <SuggestRow exclude={ticker} />
     </Instrument>
    </Page>
  );
}
