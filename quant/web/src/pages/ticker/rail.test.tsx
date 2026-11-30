import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { TickerRail, type TickerRailProps } from "./TickerRail";
import { tape } from "./model";

const t = tape(["2026-01-02", "2026-01-05", "2026-01-06", "2026-01-07"], [100, 102, 99.96, 100.96]);

function render(p: Partial<TickerRailProps>) {
  const props: TickerRailProps = { ticker: "SPY", name: "S&P 500 ETF", range: "1M", window: null, tape: null, stats: null, row: undefined, overview: undefined, history: undefined, loading: false, error: null, sel: null, pick: () => {}, ...p };
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <TickerRail {...props} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("TickerRail", () => {
  it("reads the tape with nothing selected and offers the three days", () => {
    const html = render({ tape: t, window: { first: "2026-01-02", last: "2026-01-07" }, stats: { vol: 0.2, maxDrawdown: -0.02, total: 0.0096 }, row: { ticker: "SPY", name: "SPY", error: null, last: 100.96, as_of: "2026-01-07", ret_1d: 0.01, ret_1m: 0.03, vol_1m_ann: 0.18 } });
    expect(html).toContain("closed at <b>100.96</b>");
    expect(html).toContain("+3.0% over the month");
    expect(html).toContain("20.0%");
    expect(html).toContain("worst day in the window was <b>−2.00%</b>");
    expect(html).toContain("Nothing is selected");
    expect(html).toContain("aria-pressed=\"false\"");
  });
  it("reads a selected day and where it stands", () => {
    const html = render({ tape: t, sel: "worst" });
    expect(html).toContain("The worst day in the window");
    expect(html).toContain("fell <b>2.00%</b>");
    expect(html).toContain("<b>0</b> had a lower return and <b>2</b> a higher one");
  });
  it("says plainly when the history is loading or failed, with no figures", () => {
    expect(render({ loading: true })).toContain("Reading SPY");
    const html = render({ error: new Error("no bars") });
    expect(html).toContain("could not be read: no bars");
    expect(html).not.toContain("in-figs");
  });
});
