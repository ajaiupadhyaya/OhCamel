/**
 * Compute page model (compute plan D12): pure transforms of the compute tier's reads.
 *   GET /api/ops/host      hostd snapshot and its hour of history (contract II.6)
 *   GET /api/jobs          the queue (II.2); GET /api/jobs/events streams state and progress
 *   GET /api/ops/kernels   the Rust vs Python benchmark table (docs/perf/kernels.json)
 * Missing inputs stay missing (null), never a guessed number.
 */

export interface JobRow {
  id: string;
  kind: string;
  state: string;
  submitted_at?: string | null;
  started_at?: string | null;
  finished_at?: string | null;
  progress?: number | null;
  message?: string | null;
  cpu_seconds?: number | null;
  peak_rss_bytes?: number | null;
  artifact_id?: string | null;
  submitted_by?: string | null;
  mem_class?: string | null;
  heavy?: boolean | null;
  attempts?: number | null;
  error?: string | null;
}

export interface JobEvent {
  type: "job";
  id: string;
  state: string;
  progress: number | null;
  message: string | null;
}

export interface HostHistoryPoint {
  t_ms: number;
  cpu?: number | null;
  steal?: number | null;
  mem_available?: number | null;
  groups_cpu?: Record<string, number | null | undefined> | null;
}

export interface HostIn {
  cpus?: number | null;
  latest?: { mem_total?: number | null } | null;
  history?: HostHistoryPoint[] | null;
}

export interface HostSeries {
  t: number[];
  /** Minutes before the latest sample (≤ 0): the x axis of the hour charts. */
  minAgo: number[];
  cpuCores: (number | null)[];
  slices: { name: string; y: (number | null)[] }[];
  steal: (number | null)[];
  memUsedGb: (number | null)[];
}

export interface KernelRow {
  name: string;
  python_ms: number | null;
  rust_1t_ms: number | null;
  rust_2t_ms: number | null;
  measured_on: string | null;
  /** Python ms / Rust 1-thread ms (below 1: Rust is slower). */
  speedup: number | null;
  /** Rust 1-thread ms / Rust 2-thread ms; null for a single-threaded kernel. */
  scaling: number | null;
  /** The engine this server's dispatcher runs the kernel on. */
  engine: "rust" | "python" | null;
}

const PRODUCT_PAGES: Record<string, { to: string; code: string }> = {
  "risk.mc_atlas": { to: "/risk", code: "RISK" },
  "risk.mc_intraday": { to: "/risk", code: "RISK" },
  "vol.forecast_league": { to: "/options?tab=forecasts", code: "VOL" },
  "vol.surface_history": { to: "/options?tab=history", code: "VOL" },
  "vol.surface_league": { to: "/options?tab=history", code: "VOL" },
  "cov.league": { to: "/portfolio?tab=cov", code: "PORT" },
  "farm.sweep": { to: "/research?view=farm", code: "RSCH" },
  "models.xs_lgbm": { to: "/research?view=models", code: "RSCH" },
  "regime.hmm": { to: "/macro?tab=regimes", code: "RATES" },
  "kronos.shadow": { to: "/research?view=watch", code: "RSCH" },
  "factors.screen": { to: "/research?view=watch", code: "RSCH" },
  "ops.data_integrity": { to: "/research?view=watch", code: "RSCH" },
};

/** The page that reads a job kind's artifacts; ingest kinds filter this page; others have none. */
export function pageOf(kind: string): { to: string; code: string } | null {
  if (PRODUCT_PAGES[kind]) return PRODUCT_PAGES[kind];
  if (kind.startsWith("ingest.")) return { to: `/compute?kind=${kind}`, code: "DATA" };
  return null;
}

/** "ohcamel-batch.slice" → "BATCH". */
/** Ticks every 15 minutes back from the latest sample, labelled −60 … NOW (minutes). */
export const HOUR_TICKS = [-60, -45, -30, -15, 0].map((m) => ({ at: m, label: m === 0 ? "NOW" : String(m) }));

export function sliceLabel(name: string): string {
  return name.replace(/\.slice$/, "").replace(/^ohcamel-/, "").toUpperCase();
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

export function hostSeries(host: HostIn | null | undefined): HostSeries | null {
  const h = host?.history ?? [];
  if (!h.length) return null;
  const cpus = num(host?.cpus);
  const total = num(host?.latest?.mem_total);
  const names: string[] = [];
  for (const p of h) for (const k of Object.keys(p.groups_cpu ?? {})) if (!names.includes(k)) names.push(k);
  const last = h[h.length - 1].t_ms;
  return {
    t: h.map((p) => p.t_ms),
    minAgo: h.map((p) => (p.t_ms - last) / 60_000),
    cpuCores: h.map((p) => (num(p.cpu) != null && cpus != null ? (p.cpu as number) * cpus : null)),
    slices: names.map((k) => ({ name: sliceLabel(k), y: h.map((p) => num(p.groups_cpu?.[k])) })),
    steal: h.map((p) => num(p.steal)),
    memUsedGb: h.map((p) => (total != null && num(p.mem_available) != null ? (total - (p.mem_available as number)) / 1e9 : null)),
  };
}

/** Jobs that finished within 24 hours of `nowMs`, newest first. */
export function last24h(rows: JobRow[], nowMs: number): JobRow[] {
  const since = nowMs - 24 * 3600_000;
  return rows
    .filter((r) => r.finished_at && Date.parse(r.finished_at) >= since)
    .sort((a, b) => Date.parse(b.finished_at!) - Date.parse(a.finished_at!));
}

/** Fold one SSE event into the list. A new job or a state change needs a refetch (new fields). */
export function applyEvent(rows: JobRow[], e: JobEvent): { rows: JobRow[]; refetch: boolean } {
  const i = rows.findIndex((r) => r.id === e.id);
  if (i < 0) return { rows, refetch: true };
  const r = rows[i];
  const next: JobRow = { ...r, state: e.state, progress: e.progress ?? r.progress, message: e.message ?? r.message };
  const out = rows.slice();
  out[i] = next;
  return { rows: out, refetch: e.state !== r.state };
}

export function kernelRows(body: unknown): KernelRow[] {
  const b = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const list = Array.isArray(b.kernels) ? (b.kernels as Record<string, unknown>[]) : [];
  const engines = (b.engines && typeof b.engines === "object" ? b.engines : {}) as Record<string, unknown>;
  return list.map((k) => {
    const py = num(k.python_ms);
    const r1 = num(k.rust_1t_ms);
    const r2 = num(k.rust_2t_ms);
    const name = String(k.name ?? "");
    const eng = engines[name];
    return {
      name,
      python_ms: py,
      rust_1t_ms: r1,
      rust_2t_ms: r2,
      measured_on: typeof k.measured_on === "string" ? k.measured_on : null,
      speedup: py != null && r1 ? py / r1 : null,
      scaling: r1 != null && r2 ? r1 / r2 : null,
      engine: eng === "rust" || eng === "python" ? eng : null,
    };
  });
}

/** A row's identity: the same kernel benchmarked on two hosts (the droplet and a laptop) is two rows, never one. */
export function kernelKey(r: KernelRow): string {
  return `${r.name}@${r.measured_on ?? "unknown host"}`;
}

export function measuredOn(rows: KernelRow[]): string[] {
  return [...new Set(rows.map((r) => r.measured_on).filter((m): m is string => !!m))];
}

/** One SSE `data:` line, or null when it is not a job event. */
export function parseJobEvent(data: string): JobEvent | null {
  let v: unknown;
  try {
    v = JSON.parse(data);
  } catch {
    return null;
  }
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (o.type !== "job" || typeof o.id !== "string" || typeof o.state !== "string") return null;
  return { type: "job", id: o.id, state: o.state, progress: num(o.progress), message: typeof o.message === "string" ? o.message : null };
}

// ------------------------------------------------------------------ the day on the clock (the page's scope and reading)

/** The session clock as GET /api/ops carries it (the masthead's dateline reads the same object). */
export interface ClockIn {
  is_open?: boolean | null;
  next_open?: string | null;
  next_close?: string | null;
  source?: string | null;
  note?: string | null;
}

/** One entry of GET /api/jobs/schedules. */
export interface ScheduleRow {
  name: string;
  kind?: string | null;
  cron?: string | null;
  next_run?: string | null;
  heavy?: boolean | null;
  mem_class?: string | null;
  priority?: number | null;
}

export const DAY_MS = 24 * 3600_000;
const HOUR_MS = 3600_000;

const at = (v: string | null | undefined): number | null => {
  if (!v) return null;
  const t = Date.parse(v);
  return Number.isNaN(t) ? null : t;
};

export const isFailed = (state: string): boolean => /fail|error|dead/i.test(state);
const isRunning = (state: string): boolean => state === "running";
const isQueued = (state: string): boolean => state === "queued";

const NY_PARTS = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
function nyParts(ms: number): { weekday: string; hour: number; minute: string } {
  const p = Object.fromEntries(NY_PARTS.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { weekday: p.weekday, hour: Number(p.hour) % 24, minute: p.minute };
}
/** An instant on the New York clock: "09:30". */
export function nyClock(ms: number): string {
  const p = nyParts(ms);
  return `${String(p.hour).padStart(2, "0")}:${p.minute}`;
}
/** An instant's New York weekday: "Mon". */
export const nyWeekday = (ms: number): string => nyParts(ms).weekday;

/** One run on the clock: a bar from its start to its end (or to now while it runs), as tall as the cpu-seconds it used. */
export interface DayBar {
  id: string;
  kind: string;
  t0: number;
  t1: number;
  /** cpu-seconds; null when the row carries none (a run still going, or one that reported nothing). */
  cpu: number | null;
  state: string;
  failed: boolean;
  running: boolean;
}

export interface DayRule {
  id: "open" | "close" | "now";
  t: number;
}

export interface Day {
  /** The window: 24 hours before `now`, to `now` or to the clock's next open or close when that is within 24 hours ahead. */
  t0: number;
  t1: number;
  now: number;
  bars: DayBar[];
  /** The session's rules, only where the clock states an instant inside the window; "now" when the window runs past it. */
  rules: DayRule[];
  maxCpu: number;
  /** New York hour ticks across the window. */
  ticks: { t: number; label: string; hour: number }[];
}

/** Whether a row is a run of the day: it started, and it finished within the day or is still going. */
function barOf(r: JobRow, now: number): DayBar | null {
  const start = at(r.started_at);
  if (start == null) return null;
  const running = isRunning(r.state);
  const end = running ? now : at(r.finished_at);
  if (end == null || end < now - DAY_MS) return null;
  return { id: r.id, kind: r.kind, t0: Math.max(start, now - DAY_MS), t1: Math.max(end, start), cpu: num(r.cpu_seconds), state: r.state, failed: isFailed(r.state), running };
}

/** The scope's data: every run of the last 24 hours, the session's rules and the New York hour ticks. */
export function dayOf(rows: JobRow[], clock: ClockIn | null | undefined, now: number): Day {
  const t0 = now - DAY_MS;
  const bars = rows.map((r) => barOf(r, now)).filter((b): b is DayBar => b != null).sort((a, b) => a.t0 - b.t0);
  const stated: ["open" | "close", number | null][] = [
    ["open", at(clock?.next_open)],
    ["close", at(clock?.next_close)],
  ];
  const ahead = stated.filter((x): x is ["open" | "close", number] => x[1] != null && x[1] >= t0 && x[1] <= now + DAY_MS);
  const t1 = Math.max(now, ...ahead.map(([, t]) => t));
  const rules: DayRule[] = ahead.map(([id, t]) => ({ id, t }));
  if (t1 > now) rules.push({ id: "now", t: now });
  const ticks: Day["ticks"] = [];
  for (let t = Math.ceil(t0 / HOUR_MS) * HOUR_MS; t <= t1; t += HOUR_MS) {
    const p = nyParts(t);
    // New York is a whole number of hours from UTC, so its whole hours are UTC's.
    if (p.minute !== "00") continue;
    ticks.push({ t, hour: p.hour, label: p.hour === 0 ? `${p.weekday} 00:00` : `${String(p.hour).padStart(2, "0")}:00` });
  }
  return { t0, t1, now, bars, rules, maxCpu: Math.max(0, ...bars.map((b) => b.cpu ?? 0)), ticks };
}

/** The ticks to draw when at most `most` fit: every 1, 2, 3, 6 or 12 New York hours. */
export function thinTicks(ticks: Day["ticks"], most: number): Day["ticks"] {
  for (const step of [1, 2, 3, 6, 12]) {
    const kept = ticks.filter((k) => k.hour % step === 0);
    if (kept.length <= most) return kept;
  }
  return ticks.filter((k) => k.hour === 0);
}

export interface KindTotal {
  kind: string;
  runs: number;
  /** Total cpu-seconds of its runs of the day; null when none of them reported any. */
  cpu: number | null;
}

export interface DaySummary {
  done: number;
  failed: number;
  cancelled: number;
  running: number;
  queued: number;
  /** cpu-seconds of every run of the day that reported them; null when none did. */
  cpu: number | null;
  /** Job kinds with a run in the day, most cpu-seconds first. */
  kinds: KindTotal[];
  /** The kind that used the most cpu-seconds; null when no run reported any. */
  heaviest: KindTotal | null;
}

const sumCpu = (bars: DayBar[]): number | null => {
  const with_ = bars.filter((b) => b.cpu != null);
  return with_.length ? with_.reduce((s, b) => s + (b.cpu as number), 0) : null;
};

export function daySummary(rows: JobRow[], day: Day): DaySummary {
  const fin = day.bars.filter((b) => !b.running);
  const by = new Map<string, DayBar[]>();
  for (const b of day.bars) by.set(b.kind, [...(by.get(b.kind) ?? []), b]);
  const kinds = [...by].map(([kind, bs]) => ({ kind, runs: bs.length, cpu: sumCpu(bs) })).sort((a, b) => (b.cpu ?? -1) - (a.cpu ?? -1) || a.kind.localeCompare(b.kind));
  return {
    done: fin.filter((b) => b.state === "done").length,
    failed: fin.filter((b) => b.failed).length,
    cancelled: fin.filter((b) => b.state === "cancelled").length,
    running: rows.filter((r) => isRunning(r.state)).length,
    queued: rows.filter((r) => isQueued(r.state)).length,
    cpu: sumCpu(day.bars),
    kinds,
    heaviest: kinds.find((k) => k.cpu != null) ?? null,
  };
}

export interface KindDay {
  kind: string;
  /** Its runs of the day. */
  runs: number;
  done: number;
  failed: number;
  running: number;
  queued: number;
  cpu: number | null;
  /** 1-based rank by cpu-seconds among the day's kinds; null when it reported none. */
  rank: number | null;
  of: number;
  /** Its newest row in the list, whatever its age: the last state and what it said. */
  last: JobRow | null;
  schedules: ScheduleRow[];
  /** Heavy as the schedule (else its newest row) marks it; null when neither says. */
  heavy: boolean | null;
}

const newest = (r: JobRow): number => at(r.finished_at) ?? at(r.started_at) ?? at(r.submitted_at) ?? -Infinity;

/** One job kind over the day. A kind the list does not carry comes back with zeros and no last run. */
export function kindDay(kind: string, rows: JobRow[], day: Day, summary: DaySummary, schedules: ScheduleRow[] | null | undefined): KindDay {
  const mine = rows.filter((r) => r.kind === kind);
  const bars = day.bars.filter((b) => b.kind === kind);
  const total = summary.kinds.find((k) => k.kind === kind);
  const ranked = summary.kinds.filter((k) => k.cpu != null);
  const i = ranked.findIndex((k) => k.kind === kind);
  const last = mine.reduce<JobRow | null>((best, r) => (best == null || newest(r) > newest(best) ? r : best), null);
  const sched = (schedules ?? []).filter((s) => s.kind === kind);
  const heavy = sched.find((s) => typeof s.heavy === "boolean")?.heavy ?? (typeof last?.heavy === "boolean" ? last.heavy : null);
  return {
    kind,
    runs: bars.length,
    done: bars.filter((b) => !b.running && b.state === "done").length,
    failed: bars.filter((b) => b.failed).length,
    running: mine.filter((r) => isRunning(r.state)).length,
    queued: mine.filter((r) => isQueued(r.state)).length,
    cpu: total?.cpu ?? null,
    rank: i < 0 ? null : i + 1,
    of: ranked.length,
    last,
    schedules: sched,
    heavy,
  };
}

const DOW = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"];
const two = (n: number) => String(n).padStart(2, "0");
const int = (s: string, lo: number, hi: number): number | null => (/^\d+$/.test(s) && +s >= lo && +s <= hi ? +s : null);

/**
 * A five-field cron (New York wall time) in words: "at 18:30 on weekdays", "every 15 minutes from 10:00 to 15:45 on
 * weekdays", "at 22:30 on day 1 of each month". Null for a form this does not read, so the caller shows the cron itself.
 */
export function cronWords(cron: string | null | undefined): string | null {
  const f = (cron ?? "").trim().split(/\s+/);
  if (f.length !== 5) return null;
  const [mi, ho, dom, mon, dow] = f;
  if (mon !== "*") return null;
  let days: string;
  if (dom !== "*") {
    const d = int(dom, 1, 31);
    if (d == null || dow !== "*") return null;
    days = `on day ${d} of each month`;
  } else if (dow === "*") days = "every day";
  else if (dow === "1-5") days = "on weekdays";
  else {
    const d = int(dow, 0, 7);
    if (d == null) return null;
    days = `on ${DOW[d % 7]}`;
  }
  const m = int(mi, 0, 59);
  const h = int(ho, 0, 23);
  if (m != null && h != null) return `at ${two(h)}:${two(m)} ${days}`;
  const every = /^\*\/(\d+)$/.exec(mi);
  const span = /^(\d+)-(\d+)$/.exec(ho);
  if (every && span) {
    const n = +every[1];
    const a = int(span[1], 0, 23);
    const b = int(span[2], 0, 23);
    if (!(n > 0 && n < 60) || a == null || b == null || b < a) return null;
    return `every ${n} minutes from ${two(a)}:00 to ${two(b)}:${two(Math.floor(59 / n) * n)} ${days}`;
  }
  return null;
}
