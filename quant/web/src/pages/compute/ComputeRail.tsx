/**
 * Compute's reading: with a job kind selected, its schedule in words, its runs and cpu-seconds of the last day, its
 * last state and what it said, and whether it is heavy; with nothing selected, the day in a few sentences. Every
 * number is interpolated from the responses the page already holds; a sentence whose value is missing is dropped.
 */
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Caveats, Figures, Lineage, Method, Rail, RailHead, Reading, nodeId, useLineage } from "../../instrument";
import { fmtStamp } from "../../design/stamp";
import { fmtNum, fmtPct } from "../../lib/format";
import { cronWords, isFailed, nyClock, nyWeekday, pageOf, type ClockIn, type Day, type DaySummary, type KindDay } from "./model";

const count = (n: number, one: string, many = `${one}s`) => `${fmtNum(n, 0)} ${n === 1 ? one : many}`;
const cpuS = (v: number | null | undefined) => fmtNum(v, v != null && v > 0 && v < 10 ? 1 : 0);
const words = (a: string[]) => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}`);
const when = (iso: string | null | undefined): number | null => {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isNaN(t) ? null : t;
};

export interface Load {
  loading: boolean;
  /** What a failed read says ("DATA UNAVAILABLE"); null when it did not fail. */
  failed: string | null;
}

export interface HostNow {
  cpus?: number | null;
  cpu?: number | null;
  memUsed?: number | null;
  memTotal?: number | null;
}

function sessionLine(clock: ClockIn | null | undefined): ReactNode {
  if (!clock || typeof clock.is_open !== "boolean") return false;
  const open = when(clock.next_open);
  const close = when(clock.next_close);
  if (clock.is_open) return <>The market is open{close != null && <>, and closes at <b>{nyClock(close)}</b> New York time</>}. A job marked heavy waits for the close.</>;
  if (open == null) return <>The market is closed.</>;
  return (
    <>
      The market is closed. The next session opens {nyWeekday(open)} at <b>{nyClock(open)}</b>
      {close != null && <> and closes at <b>{nyClock(close)}</b></>} New York time.
    </>
  );
}

function KindReading({ k, source, notes, capped }: { k: KindDay; source: string; notes: string[]; capped: string | null }) {
  const { lineage } = useLineage(nodeId.job(k.kind));
  const last = k.last;
  const said = last?.error || last?.message || null;
  const lastAt = last?.finished_at ?? last?.started_at ?? last?.submitted_at ?? null;
  const page = pageOf(k.kind);
  const parts = [k.done > 0 && `${fmtNum(k.done, 0)} done`, k.failed > 0 && `${fmtNum(k.failed, 0)} failed`, k.running > 0 && `${fmtNum(k.running, 0)} running now`].filter((x): x is string => !!x);
  const sched = k.schedules.map((s) => ({ s, w: cronWords(s.cron) }));
  const next = k.schedules.map((s) => s.next_run).filter((x): x is string => !!x).sort()[0];
  return (
    <Rail>
      <RailHead id={`job · ${nodeId.job(k.kind)}`} title={lineage?.node.n || k.kind} />
      <Figures
        items={[
          { label: "Runs, last day", value: fmtNum(k.runs, 0) },
          { label: "CPU seconds", value: cpuS(k.cpu) },
          { label: "Last state", value: last ? last.state.toUpperCase() : "—", tone: last && isFailed(last.state) ? "neg" : undefined },
        ]}
      />
      <Reading
        paras={[
          sched.length > 0 && (
            <>
              {sched.map(({ s, w }, i) => (
                <span key={s.name}>
                  {i > 0 && " "}
                  {w ? (
                    <>
                      {i === 0 ? "It runs" : "It also runs"} <b>{w}</b>, New York time{sched.length > 1 && <> ({s.name})</>}.
                    </>
                  ) : (
                    <>
                      The schedule {s.name} fires it on the cron <b>{s.cron ?? "—"}</b>, New York time.
                    </>
                  )}
                </span>
              ))}
              {next && <> Its next run is due {fmtStamp(next)}.</>}
            </>
          ),
          k.runs > 0 ? (
            <>
              In the last day it ran <b>{count(k.runs, "time")}</b>
              {parts.length > 0 && <> ({words(parts)})</>}
              {k.cpu != null && (
                <>
                  {" "}
                  and used <b>{cpuS(k.cpu)} cpu-seconds</b>
                  {k.rank != null && k.of > 1 && <>, rank {fmtNum(k.rank, 0)} of the {fmtNum(k.of, 0)} job kinds that reported any</>}
                </>
              )}
              .{k.queued > 0 && <> {count(k.queued, "run")} of it {k.queued === 1 ? "is" : "are"} queued.</>}
            </>
          ) : (
            <>
              No run of it is in the last day{k.queued > 0 && <>; {count(k.queued, "run")} of it {k.queued === 1 ? "is" : "are"} queued</>}.
            </>
          ),
          last && (
            <>
              Its last run is <b>{last.state}</b>
              {lastAt && <>, {fmtStamp(lastAt)}</>}
              {said ? <>. It said: “{said}”</> : "."}
            </>
          ),
          k.heavy === true && <>It is marked <b>heavy</b>, so it never starts during the market session.</>,
          k.heavy === false && <>It is not marked heavy, so it may start during the market session.</>,
          !last && k.schedules.length === 0 && <>The jobs list and the schedule carry nothing of this kind.</>,
        ]}
      />
      {page && (
        <p className="in-open">
          <Link to={page.to}>{page.to.startsWith("/compute") ? "Show only this kind →" : "Open the page that reads it →"}</Link>
        </p>
      )}
      <Lineage id={nodeId.job(k.kind)} what={k.kind} />
      <Caveats notes={[...(capped ? [capped] : []), ...notes]} />
      <Method source={source} />
    </Rail>
  );
}

function DayReading({ day, s, clock, host, load, source, notes, capped }: { day: Day; s: DaySummary; clock: ClockIn | null | undefined; host: HostNow | null; load: Load; source: string; notes: string[]; capped: string | null }) {
  const h = s.heaviest;
  const memShare = host?.memUsed != null && host.memTotal ? host.memUsed / host.memTotal : null;
  return (
    <Rail>
      <RailHead id={`page · compute · ${count(s.kinds.length, "job kind")}`} title="The day on the clock" />
      {load.loading ? (
        <p className="in-dim">Reading the jobs list…</p>
      ) : load.failed ? (
        <p className="in-dim">The jobs list could not be read ({load.failed}), so the day is not drawn.</p>
      ) : (
        <Figures
          items={[
            { label: "Done", value: fmtNum(s.done, 0) },
            { label: "Failed", value: fmtNum(s.failed, 0), tone: s.failed > 0 ? "neg" : undefined },
            { label: "CPU seconds", value: cpuS(s.cpu) },
          ]}
        />
      )}
      <Reading
        paras={[
          !load.loading && !load.failed && (
            <>
              In the last day <b>{count(s.done, "run")}</b> finished and <b>{fmtNum(s.failed, 0)}</b> failed{s.cancelled > 0 && <>, and {fmtNum(s.cancelled, 0)} {s.cancelled === 1 ? "was" : "were"} cancelled</>}. Right now {fmtNum(s.running, 0)} {s.running === 1 ? "is" : "are"} running and {fmtNum(s.queued, 0)} {s.queued === 1 ? "is" : "are"} queued.
            </>
          ),
          s.cpu != null && (
            <>
              Together the day's runs used <b>{cpuS(s.cpu)} cpu-seconds</b> across {count(s.kinds.length, "job kind")}.
              {h && h.cpu != null && (
                <>
                  {" "}
                  The heaviest was <b>{h.kind}</b>: {cpuS(h.cpu)} cpu-seconds over {count(h.runs, "run")}{s.cpu > 0 && <>, {fmtPct(h.cpu / s.cpu, 0)} of the day's total</>}.
                </>
              )}
            </>
          ),
          sessionLine(clock),
          host?.cpu != null && (
            <>
              The host is using {fmtPct(host.cpu, 0)} of its CPU{host.cpus != null && <> across {fmtNum(host.cpus, 0)} vCPUs</>}
              {memShare != null && <> and {fmtPct(memShare, 0)} of its memory</>}.
            </>
          ),
          !load.loading && !load.failed && day.bars.length > 0 && <>Each bar is one run, from its start to its end, as tall as the cpu-seconds it used. A failed run is pink; a hollow box is a run that reported no cpu-seconds.</>,
        ]}
      />
      <p className="in-dim">Nothing is selected. Pick a job, on the clock or in the running, finished or schedule tables below, to light its runs and read it here.</p>
      <Caveats notes={[...(capped ? [capped] : []), ...(clock?.note ? [clock.note] : []), ...notes]} />
      <Method source={source} lines={clock?.source ? [["session clock", `GET /api/ops · ${clock.source}`]] : undefined} />
    </Rail>
  );
}

export function ComputeRail({ kind, ...rest }: { kind: KindDay | null; day: Day; s: DaySummary; clock: ClockIn | null | undefined; host: HostNow | null; load: Load; source: string; notes: string[]; capped: string | null }) {
  return kind ? <KindReading k={kind} source={rest.source} notes={rest.notes} capped={rest.capped} /> : <DayReading {...rest} />;
}
