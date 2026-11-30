import { renderToStaticMarkup } from "react-dom/server";
import { createRef } from "react";
import { describe, expect, it } from "vitest";
import { FIXTURE, FIXTURE_BROKEN, FIXTURE_NO_SUMMARY } from "./fixture";
import { FocusPanel } from "./FocusPanel";
import { SidePanel, type SidePanelProps } from "./SidePanel";
import { STEPS } from "./tour";
import { traceRoute, traceSteps } from "./trace";
import type { MachineOut } from "./types";
import type { Tab } from "./url";
import { indexGraph, type WebMode } from "./web";

const NOW = new Date(FIXTURE.asof);
const quiet = () => {};

function focus(out: MachineOut, id: string, mode: WebMode = "web"): string {
  const gi = indexGraph(out);
  return renderToStaticMarkup(<FocusPanel gi={gi} i={gi.byId.get(id)!} mode={mode} runs={out.runs} now={NOW} heading={createRef<HTMLHeadingElement>()} onSelect={quiet} onClose={quiet} />);
}

function side(out: MachineOut, tab: Tab, over: Partial<SidePanelProps["view"]> = {}, held: string | null = null, phone = false): string {
  return renderToStaticMarkup(
    <SidePanel
      gi={indexGraph(out)}
      view={{ sel: null, tab, step: 1, list: false, ...over }}
      runs={out.runs}
      now={NOW}
      replay={{ playing: false, held, clock: createRef<HTMLSpanElement>() }}
      onTab={quiet}
      onStep={quiet}
      onSelect={quiet}
      onReplay={quiet}
      onStopReplay={quiet}
      phone={phone}
    />,
  );
}

const CLEAN = /NaN|undefined|\[object|null/;
const VARIANTS: [string, MachineOut][] = [["full", FIXTURE], ["no summary", FIXTURE_NO_SUMMARY], ["lens unreadable", FIXTURE_BROKEN]];

describe("the panels, on every node of every fixture", () => {
  for (const [name, out] of VARIANTS) {
    it(`${name}: the focus panel and the reading print no empty value`, () => {
      for (const n of out.nodes) {
        expect(focus(out, n.id), n.id).not.toMatch(CLEAN);
        expect(side(out, "read", { sel: n.id }), n.id).not.toMatch(CLEAN);
      }
    });

    it(`${name}: every tour step and the day print no empty value`, () => {
      STEPS.forEach((_, k) => expect(side(out, "tour", { step: k + 1 }), `step ${k + 1}`).not.toMatch(CLEAN));
      expect(side(out, "day")).not.toMatch(CLEAN);
    });
  }
});

describe("SidePanel on a phone", () => {
  it("writes the whole tour as one read, with every step's title, and back and next", () => {
    const html = side(FIXTURE, "tour", { step: 3 }, null, true);
    const ctx = { runs: FIXTURE.runs, now: NOW };
    const gi = indexGraph(FIXTURE);
    expect(html.match(/class="mx-tsec"/g)).toHaveLength(STEPS.length);
    for (const s of STEPS) expect(html).toContain(renderToStaticMarkup(<h2>{s.title(gi, ctx)}</h2>));
    expect(html).toContain("back");
    expect(html).toContain("next");
    expect(html).toContain("3 / 8");
  });

  it("marks the step the view stands at, and only that one", () => {
    const html = side(FIXTURE, "tour", { step: 3 }, null, true);
    expect(html.match(/aria-current="step"/g)).toHaveLength(1);
    expect(html.indexOf('aria-current="step"')).toBeGreaterThan(html.indexOf('class="mx-tsec"'));
  });

  it("stops back at the first step and next at the last", () => {
    expect(side(FIXTURE, "tour", { step: 1 }, null, true)).toMatch(/<button type="button" disabled="">↑ back/);
    expect(side(FIXTURE, "tour", { step: 8 }, null, true)).toMatch(/<button type="button" disabled="">next ↓/);
  });

  it("has no dots and no keyboard hint: those are for a pointer", () => {
    const html = side(FIXTURE, "tour", { step: 1 }, null, true);
    expect(html).not.toContain("mx-dots");
    expect(html).not.toContain("arrow keys");
  });

  it("says tap, not click", () => {
    expect(side(FIXTURE, "read", {}, null, true)).toContain("Tap anything");
    expect(side(FIXTURE, "read")).toContain("Click anything");
  });

  it("prints no empty value in any step, on any fixture", () => {
    for (const [name, out] of VARIANTS) expect(side(out, "tour", {}, null, true), name).not.toMatch(CLEAN);
  });
});

describe("FocusPanel", () => {
  it("gives the product its provenance, and only what it has", () => {
    const farm = focus(FIXTURE, "p:farm.sweep");
    expect(farm).toContain("mx-prov");
    expect(farm).toContain("0dfae1f");
    expect(farm).toContain("python");
    const desk = focus(FIXTURE, "p:desk.report");
    expect(desk).toContain("finished");
    expect(desk).not.toContain("cpu-s");
  });

  it("shows no provenance row for what is not a product", () => {
    expect(focus(FIXTURE, "feed:prices")).not.toContain("mx-prov");
  });

  it("stamps a verdict by its word", () => {
    expect(focus(FIXTURE, "c:xsmom@sectors")).toContain("mx-verdict fail");
    expect(focus(FIXTURE, "c:tsmom@us_equity_indices")).toContain("mx-verdict pass");
    expect(focus(FIXTURE, "p:vol.forecast_league")).toContain("mx-verdict desc");
  });

  it("says a missing node is missing, with the reason, and draws no lens", () => {
    const out = structuredClone(FIXTURE) as MachineOut;
    const farm = out.nodes.find((n) => n.id === "p:farm.sweep")!;
    farm.status = "missing";
    farm.why = "Its job has not published anything yet.";
    const html = focus(out, "p:farm.sweep");
    expect(html).toContain("MISSING");
    expect(html).toContain(farm.why);
    expect(html).not.toContain("leaderboard");
  });

  it("marks an artifact when a scheduled run has been missed since", () => {
    const out = structuredClone(FIXTURE) as MachineOut;
    out.nodes.find((n) => n.id === "p:farm.sweep")!.m.stale = true;
    expect(focus(out, "p:farm.sweep")).toContain("STALE");
  });

  it("calls a return one year only on a year of closes", () => {
    const out = structuredClone(FIXTURE) as MachineOut;
    const nvda = out.nodes.find((n) => n.id === "d:NVDA")!;
    Object.assign(nvda.m, { n: 253, ret1y: 0.5, last: 100, vol: 0.4 });
    expect(focus(out, "d:NVDA")).toContain("one year");
    nvda.m.n = 40;
    const short = focus(out, "d:NVDA");
    expect(short).not.toContain("one year");
    expect(short).toContain("40 sessions");
  });

  it("follows the web mode: no web, no reads or feeds", () => {
    expect(focus(FIXTURE, "p:farm.sweep", "web")).toMatch(/reads.*feeds/s);
    expect(focus(FIXTURE, "p:farm.sweep", "reads")).not.toContain(">feeds");
    expect(focus(FIXTURE, "p:farm.sweep", "none")).not.toContain("mx-chips");
  });

  it("writes the farm's leaderboard, the leagues, the atlas and the deciles from their lenses", () => {
    /** The fixture's league node as another product, whose lens the fixture does not hold. */
    const lensOf = (kind: string, lens: unknown): string => {
      const out = structuredClone(FIXTURE) as MachineOut;
      const n = out.nodes.find((x) => x.id === "p:vol.forecast_league")!;
      n.m.kind = kind;
      n.m.lens = lens;
      return focus(out, n.id);
    };
    expect(focus(FIXTURE, "p:farm.sweep")).toContain("leaderboard");
    expect(focus(FIXTURE, "p:vol.forecast_league")).toContain("61%");
    const cov = lensOf("cov.league", { estimators: [["oas", "ndx_100", 0.1234, 2], ["oas", "sectors", 0.0987, 1], ["sample", "ndx_100", 0.14, 3]] });
    expect(cov).toContain("ndx 100");
    expect(cov).toContain("12.3%");
    expect(cov).toContain("#2");
    const atlas = lensOf("risk.mc_atlas", { measures: [["fhs", 10, -0.0345, -0.05, 200000]] });
    expect(atlas).toContain("VaR");
    expect(atlas).toContain("FHS");
    expect(atlas).toContain("−3.45%");
    const xs = lensOf("models.xs_lgbm", { deciles: [[2, 0.01], [1, -0.01]] });
    expect(xs.match(/<rect/g)).toHaveLength(2);
    expect(xs).toContain('class="neg"');
    expect(xs.indexOf("Decile 1")).toBeLessThan(xs.indexOf("Decile 2"));
  });

  it("heads every column of the leaderboard, the verdict's too", () => {
    expect(focus(FIXTURE, "p:farm.sweep")).toMatch(/<th[^>]*>verdict<\/th>/);
    expect(focus(FIXTURE, "p:farm.sweep")).not.toMatch(/<th[^>]*><\/th>/);
  });

  it("gives each cell of the leaderboard its full plain name as a title, for when the name is cut short", () => {
    const html = focus(FIXTURE, "p:farm.sweep");
    expect(html).toMatch(/<button[^>]*class="mx-tok"[^>]*title="tsmom on us equity indices"/);
  });

  it("writes a farm cell's chip in words, and a ticker's minute chip as such", () => {
    const farm = focus(FIXTURE, "p:farm.sweep");
    expect(farm).toMatch(/class="mx-chip[^"]*"[^>]*>tsmom on us equity indices</);
    expect(farm).not.toContain(">tsmom@us_equity_indices<");
    expect(focus(FIXTURE, "p:vol.forecast_league")).toMatch(/>NVDA minute</);
  });

  it("says a job's schedule in the readings' words, never the wire's", () => {
    const weekly = focus(FIXTURE, "j:regime.hmm");
    expect(weekly).toContain("once a week");
    expect(weekly).not.toContain("weekly");
    expect(weekly).toContain("heavy: never during the session");
    expect(weekly).toContain("memory class M");
    expect(focus(FIXTURE, "j:ingest.bars_daily")).toContain("on weekdays");
    expect(focus(FIXTURE, "j:signals.overlay")).toMatch(/times a day, from/);
  });

  it("lets the heading take focus, so a hop can land on it", () => {
    expect(focus(FIXTURE, "book")).toMatch(/<h2 class="mx-name" tabindex="-1">/);
  });

  it("draws no lens from a table it cannot read", () => {
    const out = structuredClone(FIXTURE) as MachineOut;
    const n = out.nodes.find((x) => x.id === "p:vol.forecast_league")!;
    for (const [kind, lens] of [
      ["vol.forecast_league", { models: "nope" }], ["cov.league", { estimators: [[1, 2]] }], ["risk.mc_atlas", {}], ["models.xs_lgbm", { deciles: [["x", null]] }], ["farm.sweep", 7],
    ] as const) {
      n.m.kind = kind;
      n.m.lens = lens;
      expect(focus(out, n.id), kind).not.toContain("mx-kv");
      expect(focus(out, n.id), kind).not.toContain("<rect");
    }
  });
});

describe("SidePanel", () => {
  it("asks for a selection when the Reading tab has none", () => {
    expect(side(FIXTURE, "read")).toContain("Click anything");
  });

  it("lists a reading's caveats", () => {
    expect(side(FIXTURE, "read", { sel: "p:farm.sweep" })).toContain("mx-notes");
  });

  it("disables back on the first step and next on the last", () => {
    expect(side(FIXTURE, "tour", { step: 1 })).toMatch(/<button[^>]*disabled[^>]*>↑ back/);
    expect(side(FIXTURE, "tour", { step: STEPS.length })).toMatch(/<button[^>]*disabled[^>]*>next ↓/);
  });

  it("marks the tour's bodies and the reading polite for a screen reader", () => {
    expect(side(FIXTURE, "tour")).toContain('aria-live="polite"');
    expect(side(FIXTURE, "read", { sel: "book" })).toContain('aria-live="polite"');
  });

  it("puts a running job first, with its progress", () => {
    const day = side(FIXTURE, "day");
    expect(day.indexOf("mx-run  running") < 0 ? day.indexOf("running") : day.indexOf("mx-run  running")).toBeLessThan(day.indexOf("Daily bars"));
    expect(day).toContain("70%");
    expect(day).toContain("--p:0.7");
  });

  it("lights the held run's row", () => {
    const held = FIXTURE.runs[0].id;
    expect(side(FIXTURE, "day", {}, held)).toMatch(/class="mx-run on/);
    expect(side(FIXTURE, "day")).not.toMatch(/class="mx-run on/);
  });

  it("will not replay an empty day", () => {
    const out = { ...FIXTURE, runs: [] };
    expect(side(out, "day")).toMatch(/<button[^>]*disabled[^>]*>▶ replay the day/);
    expect(side(out, "day")).toContain("No runs in the last day.");
  });

  it("leaves a run of a job that is not in the graph unclickable", () => {
    const out = { ...FIXTURE, runs: [{ ...FIXTURE.runs[0], kind: "gone.job" }] };
    expect(side(out, "day")).toMatch(/<button[^>]*disabled[^>]*>.*gone\.job/s);
  });
});

describe("text from the wire", () => {
  it("is escaped wherever a panel prints it", () => {
    const evil = "<img src=x onerror=alert(1)>";
    const out = structuredClone(FIXTURE) as MachineOut;
    for (const n of out.nodes) {
      n.n = evil;
      n.l = evil;
      if (typeof n.m.detail === "string") n.m.detail = evil;
      if (typeof n.m.verdict === "string") n.m.verdict = evil;
      if (Array.isArray(n.m.notes)) n.m.notes = [evil];
    }
    out.runs = out.runs.map((r) => ({ ...r, msg: evil }));
    for (const id of ["p:farm.sweep", "d:NVDA", "j:farm.sweep", "feed:prices", "book"]) {
      expect(focus(out, id), id).not.toContain("<img");
      expect(side(out, "read", { sel: id }), id).not.toContain("<img");
    }
    expect(side(out, "day")).not.toContain("<img");
    STEPS.forEach((_, k) => expect(side(out, "tour", { step: k + 1 })).not.toContain("<img"));
  });
});

describe("the commit SHA (the owner's ruling, 2026-11-20)", () => {
  // The public app sends no SHA (quant/src/ohcamel_quant/api/redact.py), so a product's manifest arrives without
  // `code`: the provenance line then shows no code at all -- not an empty one, not a placeholder.
  const withoutCode: MachineOut = JSON.parse(JSON.stringify(FIXTURE));
  for (const n of withoutCode.nodes) delete (n.m as Record<string, unknown>).code;
  const sha = String((FIXTURE.nodes.find((n) => n.id === "p:farm.sweep")!.m as Record<string, unknown>).code);

  it("renders no code line when the manifest carries none", () => {
    const html = focus(withoutCode, "p:farm.sweep");
    expect(html).toContain("mx-prov");
    expect(html).not.toMatch(/>code\b|code <b/);
    expect(html).not.toContain(sha.slice(0, 7));
  });

  it("renders it only when the field is present", () => {
    expect(focus(FIXTURE, "p:farm.sweep")).toContain(sha.slice(0, 7));
  });
});

describe("SidePanel and the test", () => {
  const gi = indexGraph(FIXTURE);
  const base = {
    gi, view: { sel: null, tab: "tour" as Tab, step: 1, list: false }, runs: FIXTURE.runs, now: NOW,
    replay: { playing: false, held: null, clock: createRef<HTMLSpanElement>() },
    onTab: quiet, onStep: quiet, onSelect: quiet, onReplay: quiet, onStopReplay: quiet,
  };
  const idle = { run: null, hold: null, go: quiet, pause: quiet, stop: quiet };

  it("offers the test above the tabs, naming the series it will follow", () => {
    const html = renderToStaticMarkup(<SidePanel {...base} trace={idle} onTest={quiet} />);
    expect(html).toContain("Run a test");
    expect(html).toContain("Follow NVDA from the outside world to the book");
    expect(html.indexOf("Run a test")).toBeLessThan(html.indexOf('role="tablist"'));
    const spy = renderToStaticMarkup(<SidePanel {...base} view={{ ...base.view, sel: "d:SPY" }} trace={idle} onTest={quiet} />);
    expect(spy).toContain("Follow SPY from");
  });

  it("offers no test where the page cannot run one", () => {
    expect(renderToStaticMarkup(<SidePanel {...base} />)).not.toContain("Run a test");
  });

  it("shows each step of a running test in place of the tabs, and prints no empty value", () => {
    const route = traceRoute(gi, gi.byId.get("d:NVDA")!)!;
    const steps = traceSteps(gi, route, { runs: FIXTURE.runs, now: NOW });
    steps.forEach((s, at) => {
      const html = renderToStaticMarkup(<SidePanel {...base} trace={{ ...idle, run: { who: "NVDA", route, steps, at, paused: false }, hold: 9000 }} onTest={quiet} />);
      expect(html, s.key).not.toContain('role="tablist"');
      expect(html, s.key).toContain(s.kicker);
      expect(html, s.key).toContain("end test");
      expect(html, s.key).not.toMatch(CLEAN);
    });
    const last = renderToStaticMarkup(<SidePanel {...base} trace={{ ...idle, run: { who: "NVDA", route, steps, at: steps.length - 1, paused: false } }} onTest={quiet} />);
    expect(last).toContain("run it again");
    expect(last).not.toContain("pause");
  });
});
