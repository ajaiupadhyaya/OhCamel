import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

vi.mock("../../charts/theme", async (orig) => ({
  ...(await orig<typeof import("../../charts/theme")>()),
  useChartTheme: () => new Proxy({}, { get: () => "" }),
}));
import { ThemeProvider } from "../../lib/theme";
import StrategyLab from "../StrategyLab";

/** The band's reading over the farm.sweep artifact: the page with nothing selected, a cell, and no farm at all. */
const frame = (rows: Record<string, unknown>[]) => {
  const columns = Object.keys(rows[0]);
  return { index: rows.map((_, i) => i), columns, data: Object.fromEntries(columns.map((c) => [c, rows.map((r) => r[c] ?? null)])) };
};
const lead = (cell_id: string, verdict: string, dsr_farm: number, detail: string | null) => {
  const [strategy, universe] = cell_id.split("@");
  return { cell_id, strategy, universe, verdict, detail, dsr_farm, psr: 0.97, oos_sharpe_ann: 0.8, holdout_return: 0.03, boot_lo5: 0.1, pbo: 0.62, spa_p: 0.04, n_combos: 16, selected_params: '{"months": 12}', data_asof: "2026-10-06", ran_at: "2026-10-06T23:10:00Z" };
};
const BOARD = [lead("xsmom@sectors", "PASS", 0.97, null), lead("sma_trend@us_equity_indices", "FAIL", 0.12, "FAILED DSR 0.12 (NEEDS >= 0.95) · PBO 0.62 HIGH")];
const CELLS = [
  ...BOARD.map((r) => ({ cell_id: r.cell_id, strategy: r.strategy, universe: r.universe, status: "ok", reason: null, ran_at: r.ran_at })),
  { cell_id: "pairs@sectors", strategy: "pairs", universe: "sectors", status: "skipped", reason: "800 common live sessions (< 1512 for walk-forward)", ran_at: "2026-10-06T23:06:00Z" },
];

function render(url: string, withFarm = true) {
  const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  qc.setQueryData(["GET", "/backtest/strategies", {}], { strategies: [{ key: "xsmom", name: "Cross-sectional momentum" }], caps: {} });
  qc.setQueryData(["GET", "/health", {}], {});
  if (withFarm) {
    qc.setQueryData(["GET", "/artifacts/farm.sweep/latest", {}], { id: "run1", kind: "farm.sweep", data_asof: "2026-10-06", verdict: "FAIL", verdict_detail: "1 PASS · 1 FAIL · 1 skipped", notes: ["Universes are today's members: survivorship is not corrected."], tables: ["leaderboard", "cells"] });
    qc.setQueryData(["GET", "/artifacts/farm.sweep/run1/leaderboard", {}], frame(BOARD));
    qc.setQueryData(["GET", "/artifacts/farm.sweep/run1/cells", {}], frame(CELLS));
  }
  return renderToStaticMarkup(
    <QueryClientProvider client={qc}>
      <ThemeProvider>
        <MemoryRouter initialEntries={[url]}>
          <StrategyLab />
        </MemoryRouter>
      </ThemeProvider>
    </QueryClientProvider>,
  );
}
const rail = (html: string) => html.slice(html.indexOf("in-band-rail"), html.indexOf("in-ledger"));

describe("Strategy Lab's instrument band", () => {
  it("with nothing selected says the run in counts, each gate, the best cell and the farm's own caveats", () => {
    const html = render("/research?view=farm");
    const r = rail(html);
    expect(html).not.toContain("has-sel");
    expect(r).toContain("3 cells");
    expect(r).toContain("2 ran and 1 was skipped");
    expect(r).toContain("1 of 2 met DSR (at least 0.95)");
    expect(r).toContain("Cross-sectional momentum on sectors");
    expect(r).toContain("Nothing is selected");
    expect(r).toContain("survivorship is not corrected");
  });

  it("with a cell selected reads it, lights its leaderboard row and keeps the tabs under the band", () => {
    const html = render("/research?view=farm&sel=sma_trend%40us_equity_indices");
    const r = rail(html);
    expect(html).toContain("has-sel");
    expect(r).toContain("c:sma_trend@us_equity_indices");
    expect(r).toContain("16 variants");
    expect(r).toContain("Its verdict is <b>FAIL</b>");
    expect(r).toContain("It failed DSR");
    expect(r).toContain("ranks <b>2</b> of 2");
    expect(r).toContain("FAILED DSR 0.12 (NEEDS &gt;= 0.95)");
    expect(r).not.toContain("In the machine"); // no graph read, so no lineage is claimed
    expect(html.slice(html.indexOf("in-ledger"))).toMatch(/<tr[^>]*class="active"/);
    expect(html.indexOf("in-band")).toBeLessThan(html.indexOf("sl-sections"));
  });

  it("reads a skipped cell from the cells table with the farm's reason", () => {
    const r = rail(render("/research?view=farm&sel=pairs%40sectors"));
    expect(r).toContain("skipped");
    expect(r).toContain("1512 for walk-forward");
  });

  it("a selection the farm does not carry dims nothing and reads the page", () => {
    const html = render("/research?view=farm&sel=nope%40nowhere");
    expect(html).not.toContain("has-sel");
    expect(rail(html)).toContain("Nothing is selected");
  });

  it("before the farm's tables are read it says so and asserts no number", () => {
    const r = rail(render("/research?view=farm", false));
    expect(r).toContain("Reading the farm");
    expect(r).not.toMatch(/\d+ cells/);
  });
});
