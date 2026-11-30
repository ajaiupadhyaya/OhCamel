/**
 * The test: one real series followed from the outside world to the book, a stop at a time, for a visitor who has never
 * seen the machine. Where the tour is eight passages to read, this is a demonstration: it lights one route through the
 * real graph and says, at each stop, what the thing is, what it did, and why it is there.
 *
 * Pure: the graph and the runs in, a route and its captions out, as text segments for React to render as text.
 * The route is only edges the payload has. Every figure is read from the payload when the test starts; a stop that
 * has no figure to give says what it can and no more.
 */
import { dur, instant, num, nyDay, pct, plural } from "./fmt";
import { parseOverlayNote } from "./notes";
import {
  at, B, capital, feedLate, fin, inputs, jobRuns, known, list, node, ofDesk, reach, reason, refAt, S, schedule, segs, share, str, strategyCount, strs, trim,
} from "./prose";
import type { ReadingCtx, Seg } from "./prose";
import type { CentreWeb } from "./scene-geom";
import { shownLabel } from "./shown";
import type { EdgeKind, MNode } from "./types";
import { countKinds, directReaders } from "./web";
import type { GraphIndex } from "./web";

/** The ticker the test follows when the visitor has not chosen one. */
export const DEFAULT_SUBJECT = "d:NVDA";

export interface TraceRoute {
  /** The stops, in the direction data flows: node indices, each joined to the next by an edge of the graph. */
  path: number[];
  /** Where the followed series sits in `path`. */
  subject: number;
  /** Whether the route ends at the book. */
  book: boolean;
}

const kindOf = (gi: GraphIndex, i: number): MNode["k"] => node(gi, i).k;

/**
 * The shortest way from `start` to the first node `want` accepts, along the edges, in edge order; null when there is
 * none. It never goes on through `wall`: a way to a strategy that passes the book is not a way into the book.
 */
function shortest(gi: GraphIndex, start: number, want: (i: number) => boolean, wall?: number): number[] | null {
  const from = new Map<number, number | null>([[start, null]]);
  const queue = [start];
  for (let head = 0; head < queue.length; head++) {
    const u = queue[head];
    if (u !== start && want(u)) {
      const path: number[] = [];
      for (let x: number | null = u; x !== null; x = from.get(x) ?? null) path.push(x);
      return path.reverse();
    }
    if (u === wall) continue;
    for (const v of gi.down[u] ?? []) {
      if (from.has(v)) continue;
      from.set(v, u);
      queue.push(v);
    }
  }
  return null;
}

/**
 * The route the test takes for the series at `start`: where it comes from (the feed, and the job that writes it), then
 * the shortest way inward. It goes through a strategy to the book when the series reaches one; otherwise straight to
 * the book; otherwise to the first thing published from it; otherwise it stops at the series. Null when `start` is not
 * a node.
 */
export function traceRoute(gi: GraphIndex, start: number): TraceRoute | null {
  if (!Number.isInteger(start) || start < 0 || start >= gi.out.nodes.length) return null;
  const bookAt = gi.byId.get("book");
  const trades = (i: number): boolean => kindOf(gi, i) === "strategy" && bookAt !== undefined && gi.edgeAt.has(`${i}>${bookAt}`);
  const viaStrategy = shortest(gi, start, trades, bookAt);
  const inward =
    (viaStrategy && [...viaStrategy, bookAt!]) ??
    shortest(gi, start, (i) => i === bookAt) ??
    shortest(gi, start, (i) => kindOf(gi, i) === "product") ??
    [start];

  // where it comes from: a feed directly, or the job that writes it and the feed that job pulls
  const ups = gi.up[start] ?? [];
  const feedOf = (i: number): number | undefined => (gi.up[i] ?? []).find((j) => kindOf(gi, j) === "feed");
  const writer = ups.find((j) => kindOf(gi, j) === "job");
  const source = feedOf(start) !== undefined ? [feedOf(start)!] : writer === undefined ? [] : [feedOf(writer), writer].filter((j): j is number => j !== undefined);
  const before = source.filter((j) => !inward.includes(j));
  return { path: [...before, ...inward], subject: before.length, book: inward[inward.length - 1] === bookAt && inward.length > 1 };
}

/**
 * The series the test follows: the visitor's selection when it is a series, else NVDA, else the first daily series
 * whose route ends at the book, else the first series. Null when the graph has no series.
 */
export function traceSubject(gi: GraphIndex, sel: string | null): number | null {
  const chosen = sel === null ? undefined : gi.byId.get(sel);
  if (chosen !== undefined && kindOf(gi, chosen) === "series") return chosen;
  const usual = gi.byId.get(DEFAULT_SUBJECT);
  if (usual !== undefined && kindOf(gi, usual) === "series") return usual;
  const series = gi.out.nodes.map((_, i) => i).filter((i) => kindOf(gi, i) === "series");
  return series.find((i) => node(gi, i).m.track === "daily" && traceRoute(gi, i)?.book) ?? series[0] ?? null;
}

/** How a series is named on the button and in the captions: its ticker or code. */
export const subjectName = (gi: GraphIndex, i: number): string => node(gi, i).l || node(gi, i).id;

/**
 * What the scene lights at stop `stop` of the route: the stop itself, the way it came (amber, as what a node reads)
 * and the one stop ahead (cyan, as what it feeds). Before the first stop (-1) the whole route is lit ahead of its
 * start, and after the last (`path.length`) the whole route is lit behind its end.
 */
export function traceWeb(path: readonly number[], stop: number): CentreWeb | null {
  if (path.length === 0) return null;
  const k = Math.max(-1, Math.min(path.length, Math.trunc(stop)));
  const up = new Map<number, number>();
  const down = new Map<number, number>();
  if (k < 0) {
    path.slice(1).forEach((i, d) => down.set(i, d + 1));
    return { centre: path[0], web: { up, down } };
  }
  const centre = Math.min(k, path.length - 1);
  for (let j = 0; j < centre; j++) up.set(path[j], centre - j);
  if (k < path.length - 1) down.set(path[k + 1], 1);
  return { centre: path[centre], web: { up, down } };
}

// ------------------------------------------------------------------ the captions
export interface TraceStep {
  key: string;
  /** The stop in the route this step stands on: -1 before the first, `path.length` after the last. */
  stop: number;
  /** The node the camera frames, or null for the whole machine. */
  node: number | null;
  /** A line above the title: where this is in the test, and what kind of thing it is. */
  kicker: string;
  title: string;
  /** Labelled lines: "What it is", "What it did", "Why it is here". */
  rows: [string, Seg[]][];
}

const KIND: Record<MNode["k"], string> = {
  feed: "outside data", series: "a data series", job: "a scheduled job", product: "a published result", result: "a test result",
  strategy: "a strategy", limit: "a risk limit", kill: "the kill switch", book: "the book",
};

const nameOf = (n: MNode): string => (n.k === "series" ? n.l || n.id : n.n || shownLabel(n) || n.l || n.id);
const edgeKind = (gi: GraphIndex, a: number, b: number): EdgeKind | null => {
  const e = gi.edgeAt.get(`${a}>${b}`);
  return e === undefined ? null : (gi.out.edges[e]?.[2] ?? null);
};
/** A stop named in a sentence, linked: "the Exposure overlay", "NVDA", "the book". */
function the(gi: GraphIndex, i: number): Seg[] {
  const n = node(gi, i);
  if (n.k === "series" || n.k === "strategy") return [refAt(gi, i)];
  if (n.k === "book" || n.k === "kill") return [refAt(gi, i)];
  return S`the ${refAt(gi, i, nameOf(n))}${n.k === "job" && " job"}`;
}

interface Hop {
  gi: GraphIndex;
  ctx: ReadingCtx;
  route: TraceRoute;
  /** This stop, the one before and the one after, as node indices. */
  i: number;
  prev: number | null;
  next: number | null;
  /** The followed series, in words. */
  who: string;
}

function feedRows({ gi, i, next }: Hop): [string, Seg[]][] {
  const n = node(gi, i), who = str(n.m.who), asof = nyDay(str(n.m.asof));
  return [
    ["What it is", S`${B(n.l || "A feed")}: public market data from outside OhCamel${who && S`, taken from ${who}`}.`],
    ["What it did", n.m.stale === true ? S`Its ${feedLate(n.m)}` : known(asof) ? S`Its newest data here is from ${B(asof)}.` : segs("It does not say here how new its data is.")],
    ["Why it is here", S`Everything further in is worked out from feeds like this one. No number on this page is made up${next !== null && S`; ${the(gi, next)} picks this one up next`}.`],
  ];
}

/** A job's latest run of the last day, in a sentence; what is running now; or that it has not run. */
function lastRun(gi: GraphIndex, i: number, ctx: ReadingCtx): Seg[] {
  const kind = str(node(gi, i).m.kind) ?? node(gi, i).id.replace(/^j:/, "");
  const { ran, running } = jobRuns(ctx.runs, kind, ctx.now);
  if (running.length > 0) return segs("It is running right now.");
  const latest = [...ran].sort((a, b) => (instant(b.start ?? b.end) ?? 0) - (instant(a.start ?? a.end) ?? 0))[0];
  if (!latest) return segs("It has not run in the last day.");
  const when = at(latest.start ?? latest.end), a = instant(latest.start), b = instant(latest.end);
  const took = a !== null && b !== null && b >= a && S` and took ${B(dur((b - a) / 1000))}`;
  const how = latest.state === "failed" ? "failed" : latest.state === "cancelled" ? "was cancelled" : "finished";
  return S`Its latest run${when.length > 0 && S` started at ${when}`}${took}; it ${how}.`;
}

function jobRows({ gi, ctx, i, prev, next, who }: Hop): [string, Seg[]][] {
  const n = node(gi, i), when = schedule(n.m);
  const pulls = prev !== null && kindOf(gi, prev) === "feed";
  const writes = next !== null && kindOf(gi, next) === "series";
  const reads = inputs(gi, i);
  const does = pulls
    ? S`It copies the feed's newest data into the warehouse, OhCamel's own store of market history${writes && S`, which is how ${who} gets in`}.`
    : reads.length > 0
      ? S`It reads ${reads}${prev !== null && kindOf(gi, prev) === "series" && S`, ${who} among them`}.`
      : segs("It reads nothing the machine draws.");
  return [
    ["What it is", S`${B(nameOf(n))}: a program that runs by itself${when.length > 0 ? S`, ${when} New York time` : " on a schedule"}. Nobody presses a button.`],
    ["What it did", segs(does, " ", lastRun(gi, i, ctx))],
    ["Why it is here", next === null
      ? segs("Nothing reads what it makes.")
      : writes
        ? S`Without it the machine would have no ${who} to work with. Next: ${the(gi, next)} itself.`
        : kindOf(gi, next) === "product"
          ? S`What it works out is saved as a published result, ${refAt(gi, next, nameOf(node(gi, next)))}, so other parts of the machine can use it. That is the next stop.`
          : S`It leads to ${the(gi, next)}, the next stop.`],
  ];
}

function seriesRows({ gi, route, i, next }: Hop): [string, Seg[]][] {
  const n = node(gi, i), m = n.m;
  const all = gi.out.nodes.filter((x) => x.k === "series").length;
  const last = fin(m.last), ret = fin(m.ret1y), vol = fin(m.vol);
  const figures = list([
    last !== null && S`its last close here is ${B(num(last, 2))}`,
    ret !== null && S`over the past year it returned ${B(pct(ret, 1, true))}`,
    vol !== null && S`its yearly volatility is ${B(pct(vol, 1))}`,
  ]);
  const r = directReaders(gi, i), { st } = reach(gi, i);
  const onward = route.book
    ? st > 0 ? S`Further in it reaches ${ofDesk(gi, st)} and the book.` : segs("No strategy trades on it directly, but it still reaches the book. Watch how.")
    : segs("Nothing it feeds reaches the book: it is watched, not traded.");
  return [
    ["What it is", S`${B(n.l || n.id)}${n.n && n.n !== n.l && ` (${n.n})`}: one of the ${B(num(all))} data series the warehouse keeps, each a real history of one thing.`],
    ["What it did", figures.length > 0 ? capital(S`${figures}.`) : segs("The warehouse holds its history; no figure for it is given here.")],
    ["Why it is here", segs(
      r.length > 0 ? S`${B(plural(r.length, "job"))} ${r.length === 1 ? "reads" : "read"} it directly${next !== null && kindOf(gi, next) === "job" && S`; this test follows ${the(gi, next)}`}. ` : "No job reads it directly. ",
      onward,
    )],
  ];
}

function productRows({ gi, i, next, who }: Hop): [string, Seg[]][] {
  const n = node(gi, i), m = n.m, done = at(m.finished), verdict = str(m.verdict);
  const overlay = n.id === "p:signals.overlay" ? parseOverlayNote(strs(m.notes)) : null;
  const did: Seg[] = n.status === "missing"
    ? S`It is missing from the machine.${str(n.why) && ` ${reason(gi, str(n.why)!)}`}`
    : segs(
      done.length > 0 ? S`Its latest version was finished at ${done}.` : "It does not say here when it was last made.",
      m.stale === true && " A scheduled run has been missed since, so it is older than it should be.",
      verdict && S` It grades itself ${B(verdict)}: the machine marks its own work, pass or fail.`,
      overlay && overlay.forecast > 0 &&
        S` It forecasts the whole book's volatility at ${B(pct(overlay.forecast, 1))} against a ${B(share(overlay.target))} target, so it sets the scale to ${B(num(overlay.scale, 2))}.`,
    );
  const how = next === null ? null : edgeKind(gi, i, next);
  const why: Seg[] = next === null
    ? segs("Nothing in the machine reads it further.")
    : how === "scale"
      ? S`It decides how much of its capital the book puts to work. That is how ${who} reaches the book: not as a trade in ${who}, but as part of how much risk every trade takes.`
      : how === "signal"
        ? S`It carries the signals ${the(gi, next)} trades on.`
        : S`${capital(the(gi, next))} reads it next.`;
  return [
    ["What it is", S`${B(nameOf(n))}: a result the job before it worked out and saved, with a record of when and from what.`],
    ["What it did", did],
    ["Why it is here", why],
  ];
}

function strategyRows({ gi, i, next }: Hop): [string, Seg[]][] {
  const n = node(gi, i), cap = fin(n.m.capital), all = strategyCount(gi);
  return [
    ["What it is", S`${B(n.l || n.id)}: one of the desk's ${B(num(all))} ${all === 1 ? "strategy" : "strategies"}, a fixed rule that turns research into buy and sell signals.`],
    ["What it did", cap !== null ? S`It is given ${B(share(cap))} of the book's capital to trade with.` : segs("Its share of the book's capital is not given here.")],
    ["Why it is here", next !== null && kindOf(gi, next) === "book" ? segs("Its signals become orders in the book, the last stop.") : segs("It is where research turns into orders.")],
  ];
}

function bookRows({ gi, route, i, prev, who }: Hop): [string, Seg[]][] {
  const n = node(gi, i), m = n.m, st = fin(m.strategies);
  const asof = at(m.summary_asof), positions = fin(m.positions), limits = fin(m.limits), kill = str(m.kill);
  const state = list([
    positions !== null && B(plural(positions, "position")),
    limits !== null && S`${B(plural(limits, "risk limit"))} watching it`,
    kill && S`a kill switch that is ${B(kill)}`,
  ]);
  const did: Seg[] = str(m.summary_asof) && state.length > 0
    ? S`${asof.length > 0 ? S`As of ${asof}, it` : "It"} holds ${state}.`
    : str(m.summary_why) ? segs(reason(gi, str(m.summary_why)!)) : segs("Its positions are not shown here.");
  const stops = route.path.length - 1 - route.subject;
  const how = prev === null ? null : edgeKind(gi, prev, i);
  const came = how === "trade" ? "as a strategy's orders" : how === "scale" ? "through the scale on the whole book" : how === "limit" ? "through a risk limit" : "by the route just lit";
  return [
    ["What it is", S`${B(n.n || "The book")}: where every decision ends up. It is a paper account: real market prices, simulated money${st !== null && S`, traded by ${B(plural(st, "strategy", "strategies"))}`}.`],
    ["What it did", did],
    ["Why it is here", S`It is the point of the machine: research is only worth something if it survives being traded. ${who} got here in ${B(plural(stops, "step"))}, ${came}.`],
  ];
}

function otherRows({ gi, i, next }: Hop): [string, Seg[]][] {
  const n = node(gi, i);
  return [
    ["What it is", S`${B(nameOf(n))}: ${KIND[n.k] ?? "a part of the machine"}.`],
    ["Why it is here", next === null ? segs("The route ends here.") : S`It leads to ${the(gi, next)}, the next stop.`],
  ];
}

const ROWS: Partial<Record<MNode["k"], (h: Hop) => [string, Seg[]][]>> = {
  feed: feedRows, job: jobRows, series: seriesRows, product: productRows, strategy: strategyRows, book: bookRows,
};

/**
 * The test's steps for `route`: what the picture is, then every stop, then what the machine is for. Written once, when
 * the test starts, from the payload and the runs as they then stand.
 */
export function traceSteps(gi: GraphIndex, route: TraceRoute, ctx: ReadingCtx): TraceStep[] {
  const { path } = route, who = subjectName(gi, path[route.subject]);
  const c = countKinds(gi, gi.out.nodes.keys());
  const end = path[path.length - 1];

  const intro: TraceStep = {
    key: "intro",
    stop: -1,
    node: null,
    kicker: "the test · start",
    title: "What you are looking at",
    rows: [
      ["The picture", S`OhCamel is a system that researches markets and trades a paper account by itself. This is that system, drawn: ${B(num(gi.out.nodes.length))} dots, each a real thing in it, and ${B(num(gi.edgeAt.size))} lines, each a real dependency between two of them.`],
      ["How to read it", segs("The outer rings are data from the world. The dial in the middle is the day's schedule of jobs. Inside it are the results the jobs publish, and at the centre is the book they trade.")],
      ["The test", S`This follows one ${node(gi, path[route.subject]).m.track === "daily" ? "ticker" : "data series"}, ${B(who)}, from the outside world ${route.book ? "to the book" : "as far inward as it goes"}, in ${B(plural(path.length, "stop"))}. Amber is where it has been; cyan is where it goes next.`],
    ],
  };

  const stops = path.map((i, k): TraceStep => {
    const n = node(gi, i);
    const hop: Hop = { gi, ctx, route, i, prev: path[k - 1] ?? null, next: path[k + 1] ?? null, who };
    return {
      key: `${k}:${n.id}`,
      stop: k,
      node: i,
      kicker: `stop ${k + 1} of ${path.length} · ${KIND[n.k] ?? "a part of the machine"}`,
      title: n.k === "series" ? (n.n && n.n !== n.l ? `${n.l} · ${n.n}` : n.l || n.id) : nameOf(n),
      rows: (ROWS[n.k] ?? otherRows)(hop).map(([label, text]): [string, Seg[]] => [label, trim(text)]),
    };
  });

  const jobs = path.filter((i) => kindOf(gi, i) === "job").length;
  const outro: TraceStep = {
    key: "outro",
    stop: path.length,
    node: null,
    kicker: "the test · done",
    title: "What the machine is for",
    rows: [
      ["What you saw", S`${B(who)} went from a public feed ${route.book ? "to the book" : S`to ${the(gi, end)}`} through ${B(plural(jobs, "job"))}, each run on a schedule with nobody at the controls. The lit route is still on the screen.`],
      ["The purpose", S`The machine turns public market data into trading decisions and shows every step in between: ${list([
        c.series > 0 && B(plural(c.series, "data series", "data series")),
        c.job > 0 && B(plural(c.job, "scheduled job")),
        c.strategy > 0 && B(plural(c.strategy, "strategy", "strategies")),
        c.book > 0 && "one book",
      ])}. Results that fail their tests are shown as failures, not hidden.`],
      ["Try it", segs("Click any dot on the outer rings and run the test again to follow that one instead. The Tour tab walks the whole machine in eight stops, and Reading explains whatever you click.")],
    ],
  };
  return [intro, ...stops, outro].map((s) => ({ ...s, rows: s.rows.map(([l, t]): [string, Seg[]] => [l, trim(t)]) }));
}

/** A step's words, for timing how long it stays up. */
const wordsOf = (s: TraceStep): number =>
  s.rows.reduce((n, [, text]) => n + text.map((x) => ("b" in x ? x.b : x.t)).join("").split(/\s+/).filter(Boolean).length, 0);

/** How long a step stays before the test moves on: time to read it, at an unhurried pace, within 7 and 22 seconds. */
export function holdMs(s: TraceStep): number {
  return Math.round(Math.max(7000, Math.min(22000, 2500 + wordsOf(s) * 330)));
}
