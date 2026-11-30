import { describe, expect, it } from "vitest";
import { applyEvent, cronWords, dayOf, daySummary, hostSeries, kernelKey, kernelRows, kindDay, last24h, measuredOn, nyClock, pageOf, sliceLabel, thinTicks, type JobRow } from "./model";

const job = (over: Partial<JobRow>): JobRow => ({ id: "J1", kind: "risk.mc_atlas", state: "done", submitted_at: "2026-10-07T01:00:00Z", ...over });

describe("pageOf: every artifact links to the page that reads it", () => {
  it("maps each Lane M product kind to its page", () => {
    expect(pageOf("risk.mc_atlas")).toEqual({ to: "/risk", code: "RISK" });
    expect(pageOf("risk.mc_intraday")).toEqual({ to: "/risk", code: "RISK" });
    expect(pageOf("vol.forecast_league")?.to).toBe("/options?tab=forecasts");
    expect(pageOf("vol.surface_history")?.to).toBe("/options?tab=history");
    expect(pageOf("cov.league")?.to).toBe("/portfolio?tab=cov");
    expect(pageOf("farm.sweep")?.to).toBe("/research?view=farm");
    expect(pageOf("models.xs_lgbm")?.to).toBe("/research?view=models");
    expect(pageOf("regime.hmm")?.to).toBe("/macro?tab=regimes");
  });
  it("sends ingest kinds to the data freshness they feed, and has no page for API or self-test jobs", () => {
    expect(pageOf("ingest.bars_daily")).toEqual({ to: "/compute?kind=ingest.bars_daily", code: "DATA" });
    expect(pageOf("api.backtest_sweep")).toBeNull();
    expect(pageOf("ops.selftest")).toBeNull();
    expect(pageOf("nonsense")).toBeNull();
  });
});

describe("sliceLabel", () => {
  it("shortens cgroup slice names", () => {
    expect(sliceLabel("ohcamel-rt.slice")).toBe("RT");
    expect(sliceLabel("ohcamel-batch.slice")).toBe("BATCH");
    expect(sliceLabel("system.slice")).toBe("SYSTEM");
  });
});

describe("hostSeries: hostd history into chart columns", () => {
  const host = {
    cpus: 2,
    latest: { mem_total: 4e9 },
    history: [
      { t_ms: 1000, cpu: 0.5, steal: 0.01, mem_available: 3e9, groups_cpu: { "ohcamel-rt.slice": 0.1, "ohcamel-batch.slice": 0.8 } },
      { t_ms: 2000, cpu: 0.25, steal: null, mem_available: 2.5e9, groups_cpu: { "ohcamel-rt.slice": null } },
    ],
  };
  it("gives total CPU in cores, one series per slice, steal and memory used", () => {
    const s = hostSeries(host)!;
    expect(s.t).toEqual([1000, 2000]);
    expect(s.minAgo).toEqual([-1000 / 60_000, 0]);
    expect(s.cpuCores).toEqual([1, 0.5]);
    expect(s.slices.map((x) => x.name)).toEqual(["RT", "BATCH"]);
    expect(s.slices[1].y).toEqual([0.8, null]);
    expect(s.steal).toEqual([0.01, null]);
    expect(s.memUsedGb).toEqual([1, 1.5]);
  });
  it("is null without history, and leaves memory used missing without mem_total (never a guess)", () => {
    expect(hostSeries({ cpus: 2, latest: null, history: [] })).toBeNull();
    expect(hostSeries({ history: [{ t_ms: 1, cpu: 0.5, mem_available: 1 }] })!.memUsedGb).toEqual([null]);
    expect(hostSeries({ history: [{ t_ms: 1, cpu: 0.5 }] })!.cpuCores).toEqual([null]);
  });
});

describe("last24h", () => {
  it("keeps jobs finished in the last 24 hours, newest first", () => {
    const now = Date.parse("2026-10-07T12:00:00Z");
    const rows = [
      job({ id: "a", finished_at: "2026-10-07T02:00:00Z" }),
      job({ id: "b", finished_at: "2026-10-06T11:00:00Z" }),
      job({ id: "c", finished_at: "2026-10-07T10:00:00Z", state: "failed" }),
      job({ id: "d", finished_at: null, state: "running" }),
    ];
    expect(last24h(rows, now).map((r) => r.id)).toEqual(["c", "a"]);
  });
});

describe("applyEvent: the SSE stream updates the job list in place", () => {
  const rows = [job({ id: "r", state: "running", progress: 0.1, message: "fit" })];
  it("updates progress and message of a known job and asks for no refetch", () => {
    const out = applyEvent(rows, { type: "job", id: "r", state: "running", progress: 0.6, message: "paths" });
    expect(out.rows[0]).toMatchObject({ progress: 0.6, message: "paths", state: "running" });
    expect(out.refetch).toBe(false);
    expect(rows[0].progress).toBe(0.1);
  });
  it("asks for a refetch on an unknown job or a state change", () => {
    expect(applyEvent(rows, { type: "job", id: "new", state: "queued", progress: null, message: null }).refetch).toBe(true);
    const done = applyEvent(rows, { type: "job", id: "r", state: "done", progress: 1, message: null });
    expect(done.refetch).toBe(true);
    expect(done.rows[0].state).toBe("done");
  });
  it("keeps the last progress when an event carries none", () => {
    expect(applyEvent(rows, { type: "job", id: "r", state: "running", progress: null, message: null }).rows[0].progress).toBe(0.1);
  });
});

describe("kernelRows", () => {
  const body = {
    kernels: [
      { name: "svi_fit", python_ms: 16, rust_1t_ms: 0.5, rust_2t_ms: null, measured_on: "laptop", sha: "55d9c96258a3" },
      { name: "fhs_paths", python_ms: 60, rust_1t_ms: 40, rust_2t_ms: 20, measured_on: "laptop", sha: "55d9c96258a3" },
      { name: "garch_fit", python_ms: 3, rust_1t_ms: 20, rust_2t_ms: null, measured_on: "droplet", sha: "x" },
    ],
    engines: { svi_fit: "rust", fhs_paths: "python" },
  };
  it("computes the 1-thread speed-up and 2-thread scaling, and the engine each kernel runs on here", () => {
    const r = kernelRows(body);
    expect(r[0]).toMatchObject({ name: "svi_fit", speedup: 32, scaling: null, engine: "rust" });
    expect(r[1]).toMatchObject({ speedup: 1.5, scaling: 2, engine: "python" });
    expect(r[2]).toMatchObject({ speedup: 0.15, engine: null });
  });
  it("carries no commit SHA, even from a table that names one (the owner's ruling, 2026-11-20)", () => {
    for (const row of kernelRows(body)) expect(row).not.toHaveProperty("sha");
  });
  it("is empty for a body without kernels", () => {
    expect(kernelRows({})).toEqual([]);
    expect(kernelRows(null)).toEqual([]);
  });
  it("lists the distinct machines the table was measured on", () => {
    expect(measuredOn(kernelRows(body))).toEqual(["laptop", "droplet"]);
  });
  it("keys a row by kernel and host, so one kernel benched on two hosts is two distinct rows", () => {
    const two = kernelRows({ kernels: [...body.kernels, { name: "garch_fit", python_ms: 2, rust_1t_ms: 9, measured_on: "laptop" }] });
    const keys = two.map(kernelKey);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).toContain("garch_fit@droplet");
    expect(keys).toContain("garch_fit@laptop");
  });
});

describe("parseJobEvent", () => {
  it("accepts a well-formed job event and rejects anything else", async () => {
    const { parseJobEvent } = await import("./model");
    expect(parseJobEvent('{"type":"job","id":"A","state":"running","progress":0.5,"message":"x"}')).toEqual({ type: "job", id: "A", state: "running", progress: 0.5, message: "x" });
    expect(parseJobEvent('{"type":"job","id":"A","state":"done"}')).toEqual({ type: "job", id: "A", state: "done", progress: null, message: null });
    expect(parseJobEvent("not json")).toBeNull();
    expect(parseJobEvent('{"type":"host"}')).toBeNull();
    expect(parseJobEvent('{"type":"job","id":7,"state":"x"}')).toBeNull();
  });
});

describe("the day on the clock", () => {
  // Wed 7 Oct 2026, 20:00 UTC = 16:00 New York (EDT).
  const now = Date.parse("2026-10-07T20:00:00Z");
  const rows: JobRow[] = [
    job({ id: "a", kind: "risk.mc_atlas", state: "done", started_at: "2026-10-07T02:00:00Z", finished_at: "2026-10-07T02:30:00Z", cpu_seconds: 900, heavy: true }),
    job({ id: "b", kind: "risk.mc_atlas", state: "failed", started_at: "2026-10-07T10:00:00Z", finished_at: "2026-10-07T10:01:00Z", cpu_seconds: null, error: "boom" }),
    job({ id: "c", kind: "ingest.fred", state: "done", started_at: "2026-10-07T11:00:00Z", finished_at: "2026-10-07T11:00:20Z", cpu_seconds: 4.5 }),
    job({ id: "d", kind: "ingest.fred", state: "running", started_at: "2026-10-07T19:50:00Z", finished_at: null }),
    job({ id: "e", kind: "farm.sweep", state: "queued", started_at: null, finished_at: null }),
    job({ id: "f", kind: "farm.sweep", state: "done", started_at: "2026-10-05T01:00:00Z", finished_at: "2026-10-05T03:00:00Z", cpu_seconds: 7000 }),
    job({ id: "g", kind: "cov.league", state: "cancelled", started_at: "2026-10-07T12:00:00Z", finished_at: "2026-10-07T12:00:05Z", cpu_seconds: 1 }),
    job({ id: "h", kind: "cov.league", state: "done", started_at: "2026-10-06T19:00:00Z", finished_at: "2026-10-06T21:00:00Z", cpu_seconds: 50 }),
  ];
  const clock = { is_open: false, next_open: "2026-10-08T13:30:00Z", next_close: "2026-10-08T20:00:00Z", source: "alpaca", note: null };

  it("draws a bar for each run that started and ended in the day or is still going, never a queued or older one", () => {
    const d = dayOf(rows, null, now);
    expect(d.bars.map((b) => b.id)).toEqual(["h", "a", "b", "c", "g", "d"]);
    expect(d.bars.find((b) => b.id === "b")).toMatchObject({ failed: true, cpu: null });
    expect(d.bars.find((b) => b.id === "d")).toMatchObject({ running: true, t1: now, cpu: null });
    // a run that began before the window is clipped to it
    expect(d.bars.find((b) => b.id === "h")!.t0).toBe(now - 24 * 3600_000);
    expect(d.maxCpu).toBe(900);
    expect([d.t0, d.t1]).toEqual([now - 24 * 3600_000, now]);
    expect(d.rules).toEqual([]);
  });

  it("rules the session only where the clock states an instant in reach, and marks now when the window runs past it", () => {
    const d = dayOf(rows, clock, now);
    expect(d.rules).toEqual([
      { id: "open", t: Date.parse(clock.next_open) },
      { id: "close", t: Date.parse(clock.next_close) },
      { id: "now", t: now },
    ]);
    expect(d.t1).toBe(Date.parse(clock.next_close));
    // a session more than a day ahead (a weekend) is said in the reading, not drawn
    const far = dayOf(rows, { ...clock, next_open: "2026-10-12T13:30:00Z", next_close: "2026-10-12T20:00:00Z" }, now);
    expect(far.rules).toEqual([]);
    expect(far.t1).toBe(now);
    expect(dayOf(rows, { is_open: true, next_open: "nonsense", next_close: null }, now).rules).toEqual([]);
  });

  it("ticks whole New York hours and thins them to what fits", () => {
    const d = dayOf(rows, null, now);
    expect(d.ticks).toHaveLength(25);
    expect(d.ticks[0]).toMatchObject({ hour: 16, label: "16:00" });
    expect(d.ticks.find((k) => k.hour === 0)!.label).toBe("Wed 00:00");
    expect(thinTicks(d.ticks, 30)).toHaveLength(25);
    expect(thinTicks(d.ticks, 9).map((k) => k.hour)).toEqual([18, 21, 0, 3, 6, 9, 12, 15]);
    expect(thinTicks(d.ticks, 2).map((k) => k.hour)).toEqual([0, 12]);
    expect(thinTicks(d.ticks, 1).map((k) => k.hour)).toEqual([0]);
    expect(nyClock(now)).toBe("16:00");
  });

  it("sums the day: runs by state, cpu-seconds, and the heaviest kind chosen from the data", () => {
    const d = dayOf(rows, null, now);
    const s = daySummary(rows, d);
    expect(s).toMatchObject({ done: 3, failed: 1, cancelled: 1, running: 1, queued: 1, cpu: 955.5 });
    expect(s.kinds.map((k) => k.kind)).toEqual(["risk.mc_atlas", "cov.league", "ingest.fred"]);
    expect(s.heaviest).toEqual({ kind: "risk.mc_atlas", runs: 2, cpu: 900 });
  });

  it("is empty, not zero-filled, when there are no rows or no run reported cpu-seconds", () => {
    const d = dayOf([], null, now);
    expect(d.bars).toEqual([]);
    expect(d.maxCpu).toBe(0);
    expect(daySummary([], d)).toEqual({ done: 0, failed: 0, cancelled: 0, running: 0, queued: 0, cpu: null, kinds: [], heaviest: null });
    const only = [rows[1], rows[3]];
    const s = daySummary(only, dayOf(only, null, now));
    expect(s.cpu).toBeNull();
    expect(s.heaviest).toBeNull();
    expect(s.kinds).toHaveLength(2);
  });

  it("reads one job kind: its runs, rank, last state and message, schedule and heavy mark", () => {
    const d = dayOf(rows, null, now);
    const s = daySummary(rows, d);
    const sched = [
      { name: "atlas-nightly", kind: "risk.mc_atlas", cron: "30 21 * * 1-5", heavy: true, next_run: "2026-10-08T01:30:00Z" },
      { name: "fred", kind: "ingest.fred", cron: "0 7 * * *", heavy: false },
    ];
    const k = kindDay("risk.mc_atlas", rows, d, s, sched);
    expect(k).toMatchObject({ runs: 2, done: 1, failed: 1, running: 0, queued: 0, cpu: 900, rank: 1, of: 3, heavy: true });
    expect(k.last?.id).toBe("b");
    expect(k.last?.error).toBe("boom");
    expect(k.schedules.map((x) => x.name)).toEqual(["atlas-nightly"]);
    expect(kindDay("ingest.fred", rows, d, s, sched)).toMatchObject({ runs: 2, done: 1, running: 1, cpu: 4.5, rank: 3, heavy: false });
    // queued only, its one finished run older than the day: no runs, no cpu, no rank; its newest row is the queued one
    const farm = kindDay("farm.sweep", rows, d, s, null);
    expect(farm).toMatchObject({ runs: 0, queued: 1, cpu: null, rank: null, heavy: null, schedules: [] });
    expect(farm.last?.id).toBe("e");
    // heavy falls back to the newest row's own mark when no schedule lists the kind
    expect(kindDay("risk.mc_atlas", [rows[0]], dayOf([rows[0]], null, now), daySummary([rows[0]], dayOf([rows[0]], null, now)), []).heavy).toBe(true);
    expect(kindDay("nonsense", rows, d, s, sched)).toMatchObject({ runs: 0, cpu: null, rank: null, last: null, heavy: null });
  });

  it("says a cron in words, and nothing for a form it does not read", () => {
    expect(cronWords("30 18 * * 1-5")).toBe("at 18:30 on weekdays");
    expect(cronWords("5 4 * * *")).toBe("at 04:05 every day");
    expect(cronWords("30 8 * * 6")).toBe("at 08:30 on Saturdays");
    expect(cronWords("0 7 * * 0")).toBe("at 07:00 on Sundays");
    expect(cronWords("30 22 1 * *")).toBe("at 22:30 on day 1 of each month");
    expect(cronWords("*/15 10-15 * * 1-5")).toBe("every 15 minutes from 10:00 to 15:45 on weekdays");
    expect(cronWords("*/30 10-15 * * 1-5")).toBe("every 30 minutes from 10:00 to 15:30 on weekdays");
    expect(cronWords("0 9,15 * * 1-5")).toBeNull();
    expect(cronWords("0 9 * 3 *")).toBeNull();
    expect(cronWords("nonsense")).toBeNull();
    expect(cronWords(null)).toBeNull();
  });
});
