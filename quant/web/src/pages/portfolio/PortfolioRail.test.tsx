import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { PortfolioRail, type Read } from "./PortfolioRail";
import { correlationsOf } from "./model";
import type { DecompPosition, DecompositionOut, PerformanceOut } from "./types";

const pos = (ticker: string, weight: number, pct_var: number): DecompPosition =>
  ({ ticker, weight, pct_var, vol_annualized: 0.21, standalone_var: 0.031, standalone_var_usd: 31_000, component_var: 0.012, component_var_usd: 12_000, incremental_var: 0.009, incremental_var_usd: 9_000, pct_es: pct_var, hist_pct_es: pct_var }) as DecompPosition;

const d = {
  portfolio: { holdings: [], notional: 1_000_000, benchmark: "SPY", observations: 2500, start: "2016-01-04", end: "2026-10-30" },
  alpha: 0.99,
  horizon: 1,
  positions: [pos("SPY", 0.5, 0.55), pos("QQQ", 0.2, 0.4), pos("TLT", 0.3, 0.05)],
  totals: { parametric_var: 0.0213, parametric_es: 0.0244, historical_var: 0.0271, diversification_benefit_var: 0.0041, diversification_ratio: 1.31, parametric_var_usd: 21_300 },
  correlation: { index: ["SPY", "QQQ", "TLT"], columns: ["SPY", "QQQ", "TLT"], data: { SPY: [1, 0.9, -0.3], QQQ: [0.9, 1, -0.2], TLT: [-0.3, -0.2, 1] } },
  benchmark: { benchmark: "SPY", portfolio_beta: 0.82, position_beta: { SPY: 1, QQQ: 1.17, TLT: -0.2 } },
  method: { euler: "Tasche (2000)" },
  notes: ["QQQ: 3 sessions filled"],
} as unknown as DecompositionOut;

const perf = {
  portfolio: { benchmark: "SPY", rebalance: "monthly", end: "2026-10-30", current_weights: { QQQ: 0.223 }, ruined: null },
  summary: { start: "2016-01-04", end: "2026-10-30", cagr: 0.091, vol_ann: 0.118, sharpe: 0.77, max_drawdown: -0.243, max_drawdown_trough: "2022-10-14" },
  relative: { beta: 0.82, alpha_ann: 0.004, alpha_t: 0.6 },
  method: {},
} as unknown as PerformanceOut;

const read = <T,>(data?: T, extra: Partial<Read<T>> = {}): Read<T> => ({ data, isLoading: false, error: null, ...extra });
const corr = correlationsOf(d.correlation);

function html(props: Partial<Parameters<typeof PortfolioRail>[0]>) {
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <PortfolioRail sel={null} empty={false} decomposition={read(d)} performance={read(perf)} corr={corr} pick={() => {}} stale={false} {...props} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("PortfolioRail", () => {
  it("reads the portfolio when nothing is selected, and says what can be picked", () => {
    const h = html({});
    expect(h).toContain("holds <b>3</b> positions");
    expect(h).toContain("SPY carries the most risk");
    expect(h).toContain("55.0%");
    expect(h).toContain("+9.1%");
    expect(h).toContain("rebalanced monthly");
    expect(h).toContain("Nothing is selected.");
    expect(h).toContain("Tasche (2000)");
  });

  it("reads a selected holding: weight, share of risk, rank, drift, beta and what it moves with", () => {
    const h = html({ sel: "QQQ" });
    expect(h).toContain("d:QQQ");
    expect(h).toContain("<b>20.0%</b> of the portfolio");
    expect(h).toContain("<b>40.0%</b>");
    expect(h).toContain("more risk than weight");
    expect(h).toContain("ranks <b>3</b> by size and <b>2</b> by share of risk");
    expect(h).toContain("22.3%");
    expect(h).toContain("1.17");
    expect(h).toContain("SPY (0.90)");
    expect(h).toContain("QQQ: 3 sessions filled");
    expect(h).toContain("/ticker/QQQ");
  });

  it("drops the performance sentences when the tear sheet has not come back, and says so", () => {
    const h = html({ performance: read<PerformanceOut>(undefined, { isLoading: true }) });
    expect(h).not.toContain("compounded");
    expect(h).not.toContain("CAGR");
    expect(h).toContain("still being read");
  });

  it("states no compounded figure for a book that lost all its equity", () => {
    const ruined = { portfolio: { end: "2026-10-30", ruined: { date: "2020-11-05", return: -1.583 } }, summary: {} } as unknown as PerformanceOut;
    const h = html({ performance: read(ruined) });
    expect(h).not.toContain("compounded at");
    expect(h).toContain("5 Nov 2020");
  });

  it("says a selection that is not a holding is not one, and reads the portfolio", () => {
    const h = html({ sel: "GLD" });
    expect(h).toContain("<b>GLD</b> is selected, but it is not a holding");
    expect(h).toContain("holds <b>3</b> positions");
  });

  it("says plainly when it is empty, loading or failed, and when the inputs are stale", () => {
    expect(html({ empty: true })).toContain("no holdings");
    expect(html({ decomposition: read<DecompositionOut>(undefined, { isLoading: true }) })).toContain("being computed");
    expect(html({ decomposition: read<DecompositionOut>(undefined, { error: { message: "no price history for ZZZ" } }) })).toContain("no price history for ZZZ");
    expect(html({ stale: true })).toContain("inputs changed");
  });
});
