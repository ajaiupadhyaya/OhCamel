import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import type { BacktestOut, Estimate, RiskSummaryOut } from "../portfolio/types";
import { atlasBooks, atlasRows } from "./atlas";
import { RiskRail, type AtlasState, type RiskRailProps } from "./RiskRail";

const est = (model: string, alpha: number, v: number | null, extra: Partial<Estimate> = {}): Estimate => ({ model, alpha, horizon: 1, var: v, es: v == null ? null : v * 1.25, var_usd: v == null ? null : v * 1e6, es_usd: v == null ? null : v * 1.25e6, ...extra });

const summary = {
  portfolio: { holdings: [{ ticker: "SPY", weight: 0.6 }, { ticker: "TLT", weight: 0.4 }], notional: 1_000_000, benchmark: "SPY", observations: 2500, start: "2016-01-04", end: "2026-10-06" },
  alphas: [0.99, 0.95],
  horizon: 1,
  estimates: [est("historical", 0.99, 0.02, { notes: ["Quantile read from 2500 days."] }), est("gjr_garch", 0.99, 0.03), est("historical", 0.95, 0.012), est("gjr_garch", 0.95, 0.018), est("evt_pot", 0.99, null, { error: "too few exceedances" })],
  table: {},
  stats: { mean_daily: 0.0003, vol_daily: 0.008, vol_annualized: 0.127, skew: -0.41, excess_kurtosis: 6.2, min: -0.061, max: 0.05, jarque_bera: { stat: 900, p_value: 0 }, max_drawdown: -0.21 },
  distribution: { centers: [-0.01, 0.01], counts: [40, 60], normal_expected: [45, 55], t_expected: null },
  method: { ewma_lambda: 0.94 },
  notes: ["TLT history starts later than SPY."],
  provenance: [{ source: "yahoo", fetched_at: "2026-10-07T06:00:00Z" }],
} as unknown as RiskSummaryOut;

const backtest = {
  alpha: 0.99,
  ranking_by_fz0: ["gjr_garch", "historical"],
  scorecards: {
    historical: { T: 500, exceptions: 11, expected: 5, exception_rate: 0.022, kupiec: { lr: 5, p_value: 0.02 }, christoffersen: { lr_ind: 1, p_value_ind: 0.4, lr_cc: 1, p_value_cc: 0.1 }, traffic_light: { zone: "yellow", cumulative_probability: 0.99, exceptions: 11, T: 500, green_max: 8, yellow_max: 14 }, dq: null, acerbi_szekely_z2: null, quantile_score: null, fz0_loss: null, mean_var: null, mean_es: null },
  },
} as unknown as BacktestOut;

const noAtlas: AtlasState = { manifest: null, books: [], alpha: 0.99, h: 1, paths: null, loading: false, absent: "NOT YET RUN" };
const rec = (book: string, method: string, v: number) => ({ book, method, alpha: 0.99, horizon: 1, var: v, es: v * 1.3, n_paths: 1_000_000 });
const atlas: AtlasState = {
  manifest: { id: "A1", kind: "risk.mc_atlas", data_asof: "2026-10-06", notes: ["Books are rebalanced monthly."], engine: "rust" },
  books: atlasBooks(atlasRows([rec("core", "fhs", 0.0201), rec("core", "t_copula", 0.0233), rec("spy", "fhs", 0.031), rec("spy", "t_copula", 0.029)])!, 0.99, 1),
  alpha: 0.99,
  h: 1,
  paths: 1_000_000,
  loading: false,
  absent: null,
};

const base: RiskRailProps = { sel: null, mode: "portfolio", empty: false, summary, summaryLoading: false, summaryError: null, alpha: 0.99, horizon: 1, backtest: undefined, atlas: noAtlas };

function render(p: Partial<RiskRailProps>) {
  const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  qc.setQueryData(["GET", "/machine", {}], { asof: "2026-10-07", nodes: [{ id: "p:risk.mc_atlas", k: "product", l: "risk.mc_atlas", n: "MC atlas", m: {} }], edges: [] });
  return renderToStaticMarkup(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <RiskRail {...base} {...p} />
      </MemoryRouter>
    </QueryClientProvider>,
  ).replace(/<!-- -->/g, "");
}

describe("Risk's reading", () => {
  it("with nothing selected, reads the portfolio from the summary and says what can be picked", () => {
    const html = render({});
    expect(html).toContain("holds <b>2</b> names");
    expect(html).toContain("2,500 daily returns");
    expect(html).toContain("<b>2.00%</b> (Historical)");
    expect(html).toContain("<b>3.00%</b> (GJR-GARCH-t)");
    expect(html).toContain("a spread of 1.50×");
    expect(html).toContain("EVT (POT) returned no usable estimate");
    expect(html).toContain("Nothing is selected");
    expect(html).toContain("TLT history starts later than SPY.");
    expect(html).toContain("not yet run");
    expect(html).not.toContain("In the machine");
  });
  it("reads a selected model: its VaR and ES, its rank, and no backtest claim until one is loaded", () => {
    const html = render({ sel: "historical" });
    expect(html).toContain("<h2>Historical</h2>");
    expect(html).toContain("<b>2.00%</b> ($20.0K)");
    expect(html).toContain("<b>2.50%</b> ($25.0K)");
    expect(html).toContain("it ranks <b>2</b> by size of loss");
    expect(html).toContain("has not returned a result for this model");
    expect(html).toContain("Quantile read from 2500 days.");
    expect(html).not.toContain("In the machine");
  });
  it("adds the model's backtest once the response is loaded", () => {
    const html = render({ sel: "historical", backtest });
    expect(html).toContain("on <b>11</b> days where 5.0 were promised");
    expect(html).toContain("<b>rejects</b> that breach rate (p 0.020)");
    expect(html).toContain("do not cluster in time");
    expect(html).toContain("yellow zone");
    expect(html).toContain("ranks 2 of 2");
  });
  it("says a model returned no estimate instead of a number", () => {
    const html = render({ sel: "evt_pot" });
    expect(html).toContain("returned no usable VaR at 99%");
    expect(html).toContain("too few exceedances");
    expect(html).not.toContain("by size of loss");
  });
  it("reads a selected book from the atlas, with its place in the machine", () => {
    const html = render({ sel: "book:core", atlas });
    expect(html).toContain("<h2>CORE</h2>");
    expect(html).toContain("<b>2.01%</b>");
    expect(html).toContain("<b>2.33%</b>");
    expect(html).toContain("0.32% more");
    expect(html).toContain("ranks <b>2</b> of 2 books");
    expect(html).toContain("1,000,000 simulated paths");
    expect(html).toContain("In the machine");
    expect(html).toContain("Books are rebalanced monthly.");
  });
  it("with no portfolio, reads the atlas and says why the figure changed", () => {
    const html = render({ mode: "atlas", empty: true, summary: undefined, atlas });
    expect(html).toContain("No portfolio is committed");
    expect(html).toContain("<b>2</b> reference books");
    expect(html).toContain("SPY carries the largest simulated VaR at 3.10%");
    expect(html).toContain("for 1 of the 2 books");
    expect(html).toContain("In the machine");
  });
  it("states loading, an unavailable summary and a selection that is not loaded, plainly", () => {
    expect(render({ summary: undefined, summaryLoading: true })).toContain("is being computed");
    const failed = render({ mode: "atlas", summary: undefined, summaryError: "503 data unavailable" });
    expect(failed).toContain("unavailable (503 data unavailable)");
    expect(failed).toContain("cannot be read: not yet run");
    expect(render({ sel: "nonsense" })).toContain("nonsense, is not among what is loaded now");
  });
});
