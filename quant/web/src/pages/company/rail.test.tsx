import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { ApiError } from "../../lib/api";
import { CompanyRail, type CompanyRailProps } from "./CompanyRail";
import { scoreFacts, tracks } from "./model";
import type { Ratios, Scores } from "./types";

const frame = { index: ["2022-12-31", "2023-12-31", "2024-12-31"], columns: [], data: { revenue_growth: [null, 0.1, 0.02], gross_margin: [0.4, 0.42, 0.45], net_margin: [0.1, 0.02, -0.04] } };
const ratios = { ticker: "ACME", name: "Acme Corp", cik: "1", latest_fiscal_year_end: "2024-12-31", annual: frame, ttm: { index: [], columns: [], data: {} }, latest: { basis: "fy", period_end: "2024-12-31", values: {} }, growth_cagr: { revenue: { "1y": 0.02, "3y": null } }, groups: {}, method: { model: "accounting ratios" }, notes: ["ratios needing an opening balance are null for the first period"], provenance: [{ source: "sec-edgar", fetched_at: "2026-11-28T10:00:00Z" }] } as unknown as Ratios;
const scores = { piotroski: { score: 6, signals: [{ name: "F_dMARGIN", description: "", value: 1, inputs: {} }], missing: [], reference: "" }, altman_z2: { z: null, missing: [], reference: "" }, beneish: { m: -2.4, flag: false, threshold: -1.78, indices: [{ name: "GMI", value: 0.93, coefficient: 0.528 }], missing: [], reference: "" }, sloan: { ratio: null, missing: [], reference: "" } } as unknown as Scores;

function render(p: Partial<CompanyRailProps>) {
  const ts = p.tracks ?? [];
  const props: CompanyRailProps = { ticker: "ACME", profile: undefined, ratios: undefined, scores: null, basis: "annual", tracks: ts, selected: undefined, tab: "statements", loading: false, error: null, pick: () => {}, ...p };
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <CompanyRail {...props} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("CompanyRail", () => {
  const ts = tracks(frame);
  it("reads the company from the response with nothing selected, and says what can be picked", () => {
    const html = render({ ratios, tracks: ts });
    expect(html).toContain("Revenue grew");
    expect(html).toContain("2.0%");
    expect(html).toContain("over the last 1 fiscal year");
    expect(html).toContain("sec-edgar");
    expect(html).toContain("Nothing is selected");
    expect(html).not.toContain("DCF tab");
  });
  it("reads a selected measure: its latest, its change, its range and the screens that bear on it", () => {
    const html = render({ ratios, tracks: ts, selected: ts.find((t) => t.key === "gross_margin"), scores: scoreFacts(scores) });
    expect(html).toContain("Gross margin was <b>45.0%</b> in FY24");
    expect(html).toContain("5.0 points");
    expect(html).toContain("gross-margin test passes");
    expect(html).toContain("0.93");
    expect(html).toContain("Open its row on the Ratios tab");
  });
  it("calls a margin below zero a loss, and drops the score sentences when there are no scores", () => {
    const html = render({ ratios, tracks: ts, selected: ts.find((t) => t.key === "net_margin") });
    expect(html).toContain("Below zero, it is a loss.");
    expect(html).not.toContain("Piotroski");
  });
  it("says plainly when the filings cannot be read, with no numbers", () => {
    const html = render({ error: new ApiError(503, "offline mode: SEC filings are fetched online only", "/api/fundamentals/ACME/ratios") });
    expect(html).toContain("could not read ACME");
    expect(html).toContain("SEC filings are fetched online only");
    expect(html).not.toContain("Nothing is selected");
  });
  it("says it is loading while it is", () => {
    expect(render({ loading: true })).toContain("Reading ACME");
  });
});
