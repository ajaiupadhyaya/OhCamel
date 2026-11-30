import { describe, expect, it } from "vitest";
import { FIXTURE, FIXTURE_BROKEN, FIXTURE_NO_SUMMARY } from "./fixture";
import { pct } from "./fmt";
import type { ReadingCtx } from "./prose";
import { edgeStyle, FLOW, glowOf, OUTSIDE } from "./scene-geom";
import { DEFAULT_SUBJECT, holdMs, subjectName, traceRoute, traceSteps, traceSubject, traceWeb } from "./trace";
import type { TraceStep } from "./trace";
import type { MachineOut } from "./types";
import { indexGraph } from "./web";

const ctxOf = (fx: MachineOut): ReadingCtx => ({ runs: fx.runs, now: new Date(fx.asof) });
const clone = (fx: MachineOut = FIXTURE): MachineOut => structuredClone(fx) as MachineOut;
const ids = (fx: MachineOut, path: number[]): string[] => path.map((i) => fx.nodes[i].id);
const text = (s: TraceStep): string => [s.kicker, s.title, ...s.rows.map(([label, t]) => `${label}: ${t.map((x) => ("b" in x ? x.b : x.t)).join("")}`)].join("\n");
const routeOf = (fx: MachineOut, id: string) => {
  const gi = indexGraph(fx);
  const route = traceRoute(gi, gi.byId.get(id)!);
  if (!route) throw new Error(`no route for ${id}`);
  return { gi, route };
};
const VARIANTS: [string, MachineOut][] = [["full", FIXTURE], ["no summary", FIXTURE_NO_SUMMARY], ["lens unreadable", FIXTURE_BROKEN]];

describe("traceRoute: the way one series takes through the machine", () => {
  it("starts at the feed and the job that writes the series, and ends at the book", () => {
    const { route } = routeOf(FIXTURE, "d:NVDA");
    const path = ids(FIXTURE, route.path);
    expect(path.slice(0, 3)).toEqual(["feed:prices", "j:ingest.bars_daily", "d:NVDA"]);
    expect(path[path.length - 1]).toBe("book");
    expect(route.subject).toBe(2);
    expect(route.book).toBe(true);
  });

  it("is only edges the graph has, and visits no node twice", () => {
    for (const [, fx] of VARIANTS) {
      const gi = indexGraph(fx);
      fx.nodes.forEach((n, i) => {
        if (n.k !== "series") return;
        const { path } = traceRoute(gi, i)!;
        expect(new Set(path).size, n.id).toBe(path.length);
        for (let k = 1; k < path.length; k++) expect(gi.edgeAt.has(`${path[k - 1]}>${path[k]}`), `${n.id} stop ${k}`).toBe(true);
      });
    }
  });

  it("goes through a strategy when the series reaches one", () => {
    const { route } = routeOf(FIXTURE, "d:SPY");
    const kinds = route.path.map((i) => FIXTURE.nodes[i].k);
    expect(kinds).toContain("strategy");
    expect(kinds[kinds.length - 1]).toBe("book");
    expect(kinds[kinds.length - 2]).toBe("strategy");
  });

  it("stops short of the book for a series nothing carries there, and says so", () => {
    const { gi, route } = routeOf(FIXTURE, "f:VIXCLS");
    if (route.book) return; // the fixture carries it to the book: nothing to say
    const steps = traceSteps(gi, route, ctxOf(FIXTURE));
    expect(steps.map(text).join("\n")).toMatch(/watched, not traded|as far inward as it goes/);
  });

  it("is the series alone when it has no edges, and null for what is not a node", () => {
    const fx = clone();
    fx.nodes.push({ id: "d:LONE", k: "series", l: "LONE", n: "Lone", ring: "daily", at: { sec: "eq", i: 9 }, m: { track: "daily" } });
    const gi = indexGraph(fx);
    const lone = gi.byId.get("d:LONE")!;
    expect(traceRoute(gi, lone)).toEqual({ path: [lone], subject: 0, book: false });
    expect(traceRoute(gi, -1)).toBeNull();
    expect(traceRoute(gi, fx.nodes.length)).toBeNull();
    expect(traceRoute(gi, 1.5)).toBeNull();
    const steps = traceSteps(gi, traceRoute(gi, lone)!, ctxOf(fx));
    expect(steps).toHaveLength(3);
    expect(steps.map(text).join("\n")).not.toMatch(/NaN|undefined|\[object|null/);
  });

  it("does not loop on a cycle", () => {
    const fx = clone();
    const gi0 = indexGraph(fx);
    fx.edges.push([gi0.byId.get("book")!, gi0.byId.get("j:ingest.bars_daily")!, "read"]);
    const { route } = routeOf(fx, "d:NVDA");
    expect(new Set(route.path).size).toBe(route.path.length);
  });
});

describe("traceSubject: which series the test follows", () => {
  const gi = indexGraph(FIXTURE);
  it("is the selection when that is a series", () => {
    expect(traceSubject(gi, "d:SPY")).toBe(gi.byId.get("d:SPY"));
    expect(traceSubject(gi, "f:VIXCLS")).toBe(gi.byId.get("f:VIXCLS"));
  });
  it("is NVDA when nothing, or something that is not a series, is selected", () => {
    const nvda = gi.byId.get(DEFAULT_SUBJECT);
    expect(traceSubject(gi, null)).toBe(nvda);
    expect(traceSubject(gi, "book")).toBe(nvda);
    expect(traceSubject(gi, "no such node")).toBe(nvda);
    expect(subjectName(gi, nvda!)).toBe("NVDA");
  });
  it("without NVDA is a daily series that reaches the book, and null when there is no series", () => {
    const fx = clone();
    fx.nodes.find((n) => n.id === "d:NVDA")!.id = "d:GONE";
    const g = indexGraph(fx);
    const i = traceSubject(g, null)!;
    expect(fx.nodes[i].k).toBe("series");
    expect(traceRoute(g, i)!.book).toBe(true);
    expect(traceSubject(indexGraph({ ...clone(), nodes: [], edges: [] }), null)).toBeNull();
  });
});

describe("traceWeb: what the scene lights at a stop", () => {
  const path = [10, 11, 12, 13];
  it("lights the stop, the way it came and the one stop ahead", () => {
    const w = traceWeb(path, 2)!;
    expect(w.centre).toBe(12);
    expect([...w.web.up]).toEqual([[10, 2], [11, 1]]);
    expect([...w.web.down]).toEqual([[13, 1]]);
  });
  it("lights the whole route ahead before the first stop, and behind after the last", () => {
    const before = traceWeb(path, -1)!;
    expect(before.centre).toBe(10);
    expect([...before.web.down.keys()]).toEqual([11, 12, 13]);
    const after = traceWeb(path, path.length)!;
    expect(after.centre).toBe(13);
    expect([...after.web.up.keys()]).toEqual([10, 11, 12]);
    expect(after.web.down.size).toBe(0);
  });
  it("at the last stop has nothing ahead; an empty route lights nothing; a stop out of range is clamped", () => {
    expect(traceWeb(path, 3)!.web.down.size).toBe(0);
    expect(traceWeb([], 0)).toBeNull();
    expect(traceWeb(path, 99)!.centre).toBe(13);
    expect(traceWeb(path, -99)!.centre).toBe(10);
  });
  it("lights the route's own edges in the scene and leaves the rest dark", () => {
    const { gi, route } = routeOf(FIXTURE, "d:NVDA");
    const { path: p } = route;
    const web = [traceWeb(p, 3)!];
    expect(edgeStyle(p[2], p[3], web, new Set()).flow).toBe(FLOW.up);
    expect(edgeStyle(p[0], p[1], web, new Set()).flow).toBe(FLOW.up);
    expect(edgeStyle(p[3], p[4], web, new Set()).flow).toBe(FLOW.down);
    const spy = gi.byId.get("d:SPY")!, farm = gi.byId.get("j:farm.sweep")!;
    expect(edgeStyle(spy, farm, web, new Set())).toEqual({ level: OUTSIDE, flow: FLOW.none });
    expect(glowOf(spy, web, 1.8)).toBe(0);
    expect(glowOf(p[3], web, 1.8)).toBe(1.8);
  });
});

describe("traceSteps: the captions", () => {
  it("is an opening, one step for each stop, and a close", () => {
    const { gi, route } = routeOf(FIXTURE, "d:NVDA");
    const steps = traceSteps(gi, route, ctxOf(FIXTURE));
    expect(steps).toHaveLength(route.path.length + 2);
    expect(steps[0]).toMatchObject({ key: "intro", stop: -1, node: null, title: "What you are looking at" });
    expect(steps[steps.length - 1]).toMatchObject({ key: "outro", stop: route.path.length, node: null, title: "What the machine is for" });
    steps.slice(1, -1).forEach((s, k) => {
      expect(s.stop).toBe(k);
      expect(s.node).toBe(route.path[k]);
      expect(s.kicker).toMatch(new RegExp(`^stop ${k + 1} of ${route.path.length} · `));
      expect(s.rows.map(([label]) => label)).toContain("What it is");
      expect(s.rows.map(([label]) => label)).toContain("Why it is here");
    });
  });

  it("counts the picture as the graph has it", () => {
    const { gi, route } = routeOf(FIXTURE, "d:NVDA");
    const intro = text(traceSteps(gi, route, ctxOf(FIXTURE))[0]);
    expect(intro).toContain(`${FIXTURE.nodes.length} dots`);
    expect(intro).toContain(`${gi.edgeAt.size} lines`);
    expect(intro).toContain("NVDA");
  });

  it("gives a series its own figures, and none when it has none", () => {
    const { gi, route } = routeOf(FIXTURE, "d:NVDA");
    const nvda = FIXTURE.nodes[gi.byId.get("d:NVDA")!].m as { ret1y: number };
    const at = traceSteps(gi, route, ctxOf(FIXTURE))[1 + route.subject];
    expect(text(at)).toContain(pct(nvda.ret1y, 1, true));
    const fx = clone();
    fx.nodes.find((n) => n.id === "d:NVDA")!.m = { track: "daily" };
    const bare = routeOf(fx, "d:NVDA");
    expect(text(traceSteps(bare.gi, bare.route, ctxOf(fx))[1 + bare.route.subject])).toContain("no figure for it is given here");
  });

  it("says how the series reached the book: as orders through a strategy, or through the scale", () => {
    const spy = routeOf(FIXTURE, "d:SPY");
    expect(text(traceSteps(spy.gi, spy.route, ctxOf(FIXTURE)).at(-2)!)).toContain("as a strategy's orders");
    const fx = clone();
    const gi0 = indexGraph(fx);
    const st = new Set(fx.nodes.flatMap((n, i) => (n.k === "strategy" ? [i] : [])));
    fx.edges = fx.edges.filter(([a]) => !st.has(a));
    if (gi0.byId.has("p:signals.overlay") && traceRoute(indexGraph(fx), gi0.byId.get("d:NVDA")!)!.book) {
      const nvda = routeOf(fx, "d:NVDA");
      expect(text(traceSteps(nvda.gi, nvda.route, ctxOf(fx)).at(-2)!)).toContain("through the scale on the whole book");
    }
  });

  it("names a missing product as missing, with the server's reason", () => {
    const fx = clone();
    const { route } = routeOf(fx, "d:NVDA");
    const product = route.path.find((i) => fx.nodes[i].k === "product");
    if (product === undefined) return;
    fx.nodes[product].status = "missing";
    fx.nodes[product].why = "No artifact yet.";
    const again = routeOf(fx, "d:NVDA");
    const at = traceSteps(again.gi, again.route, ctxOf(fx))[1 + again.route.path.indexOf(product)];
    expect(text(at)).toContain("It is missing from the machine. No artifact yet.");
  });

  it("links only to nodes the graph has", () => {
    for (const [, fx] of VARIANTS) {
      const { gi, route } = routeOf(fx, "d:SPY");
      for (const s of traceSteps(gi, route, ctxOf(fx))) {
        for (const [, t] of s.rows) for (const x of t) if ("ref" in x) expect(gi.byId.has(x.ref), x.ref).toBe(true);
      }
    }
  });

  it("prints no empty value for any series of any fixture, with or without runs", () => {
    for (const [name, fx] of VARIANTS) {
      const gi = indexGraph(fx);
      fx.nodes.forEach((n, i) => {
        if (n.k !== "series") return;
        const route = traceRoute(gi, i)!;
        for (const ctx of [ctxOf(fx), { runs: [], now: new Date(NaN) }]) {
          for (const s of traceSteps(gi, route, ctx)) {
            const t = text(s);
            expect(t, `${name} ${n.id} ${s.key}`).not.toMatch(/NaN|undefined|\[object|null|—/);
            expect(t, `${name} ${n.id} ${s.key}`).not.toMatch(/ {2}| \.|\.\.| ,/);
          }
        }
      });
    }
  });
});

describe("holdMs: how long a step stays up", () => {
  it("is longer for more words, within 7 and 22 seconds", () => {
    const step = (words: number): TraceStep => ({ key: "k", stop: 0, node: 0, kicker: "", title: "", rows: [["What it is", [{ t: Array(words).fill("word").join(" ") }]]] });
    expect(holdMs(step(0))).toBe(7000);
    expect(holdMs(step(30))).toBe(12400);
    expect(holdMs(step(40))).toBeGreaterThan(holdMs(step(30)));
    expect(holdMs(step(500))).toBe(22000);
  });
});
