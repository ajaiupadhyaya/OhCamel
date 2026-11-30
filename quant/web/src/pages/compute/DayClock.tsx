/**
 * Compute's scope: the day on the clock. Every run of the last 24 hours is a bar from its start to its end along a
 * New York time axis, as tall as the cpu-seconds it used; a failed run is in the signal colour; a run that reported
 * no cpu-seconds (one still going, or one that died before reporting) is a hollow box on the baseline. The rules are
 * the session's open and close where the clock on the wire states them inside the window, and "now" when the window
 * runs past it. Selecting a bar selects its job kind: all of that kind's runs light and the rest dim.
 *
 * <Scope> draws bars but cannot make them selectable, so this is a page-local SVG in the same `in-…` classes.
 */
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { scale } from "../../instrument/geom";
import { fmtNum } from "../../lib/format";
import { nyClock, thinTicks, type Day, type DayBar } from "./model";

const PAD = { l: 58, r: 28, t: 24, b: 44 };
const RULE_WORD = { open: "open", close: "close", now: "now" } as const;

function useSize(): [React.RefObject<HTMLDivElement>, { w: number; h: number }] {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    read();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size];
}

const cpuFmt = (v: number) => fmtNum(v, v > 0 && v < 10 ? 1 : 0);
const nameOf = (b: DayBar) => `${b.kind}, ${b.state}, ${nyClock(b.t0)} to ${b.running ? "now" : nyClock(b.t1)} New York${b.cpu != null ? `, ${cpuFmt(b.cpu)} cpu-seconds` : ", no cpu-seconds reported"}`;

export function DayClock({ day, sel, onSelect, empty, legend }: { day: Day; sel: string | null; onSelect: (kind: string | null) => void; empty?: ReactNode; legend?: ReactNode }) {
  const [ref, { w, h }] = useSize();
  const nothing = day.bars.length === 0;
  const focus = sel != null && day.bars.some((b) => b.kind === sel) ? sel : null;
  const Y = useMemo(() => scale([0, day.maxCpu || 1], { label: "", fmt: cpuFmt, domain: [0, (day.maxCpu || 1) * 1.08] }, h - PAD.b, PAD.t, Math.max(3, Math.floor((h - PAD.t - PAD.b) / 44))), [day.maxCpu, h]);
  const ticks = useMemo(() => thinTicks(day.ticks, Math.max(2, Math.floor((w - PAD.l - PAD.r) / 64))), [day.ticks, w]);

  let body: ReactNode = null;
  if (!nothing && w >= 120 && h >= 120) {
    const X = (t: number) => PAD.l + ((t - day.t0) / (day.t1 - day.t0 || 1)) * (w - PAD.l - PAD.r);
    const base = h - PAD.b;
    const pick = (kind: string) => onSelect(kind === sel ? null : kind);
    const onKey = (kind: string) => (e: KeyboardEvent) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault();
      pick(kind);
    };
    // One tab stop per job kind (its first run); every bar is still a named, pressable button.
    const first = new Set<string>();
    const lit = day.bars.filter((b) => b.cpu != null && (focus == null || b.kind === focus));
    const top = lit.reduce<DayBar | null>((best, b) => (best == null || (b.cpu as number) > (best.cpu as number) ? b : best), null);
    // The selection's bars are drawn last, so they sit over the dimmed ones.
    const order = [...day.bars].sort((a, b) => Number(a.kind === focus) - Number(b.kind === focus));
    body = (
      <svg className="in-scope-svg" viewBox={`0 0 ${w} ${h}`} role="group" aria-label="Every job run of the last day on a New York time axis, as tall as the cpu-seconds it used">
        <rect className="in-ground" x={0} y={0} width={w} height={h} onClick={() => onSelect(null)} />
        {Y.ticks.map((t) => (
          <g key={`y${t}`} className={t === 0 ? "in-zero" : "in-grid"}>
            <line x1={PAD.l} x2={w - PAD.r} y1={Y(t)} y2={Y(t)} />
            <text className="in-ax" x={PAD.l - 8} y={Y(t) + 3} textAnchor="end">
              {cpuFmt(t)}
            </text>
          </g>
        ))}
        {ticks.map((k) => (
          <g key={k.t} className="in-tick">
            <line x1={X(k.t)} x2={X(k.t)} y1={base} y2={base + 5} />
            <text className="in-ax" x={X(k.t)} y={base + 17} textAnchor="middle">
              {k.label}
            </text>
          </g>
        ))}
        <text className="in-ax" x={(PAD.l + w - PAD.r) / 2} y={base + 34} textAnchor="middle">
          New York time
        </text>
        <text className="in-ax" x={PAD.l} y={PAD.t - 9}>
          cpu-seconds per run
        </text>

        {day.rules.map((r) => {
          const x = X(r.t);
          const flip = x > w - PAD.r - 80;
          return (
            <g key={r.id} className={`in-mark ${r.id === "now" ? "" : "dim"}${focus != null ? " off" : ""}`}>
              <line x1={x} x2={x} y1={PAD.t} y2={base} />
              <text className="in-lb" x={flip ? x - 4 : x + 4} y={PAD.t + (r.id === "close" ? 22 : 10)} textAnchor={flip ? "end" : "start"}>
                {RULE_WORD[r.id]} {nyClock(r.t)}
              </text>
            </g>
          );
        })}

        {order.map((b) => {
          const x0 = X(b.t0);
          const bw = Math.max(2, X(b.t1) - x0);
          const lv = focus == null ? "" : b.kind === focus ? "on" : "off";
          const tab = !first.has(b.kind);
          first.add(b.kind);
          const hollow = b.cpu == null;
          const y = hollow ? base - 5 : Y(b.cpu as number);
          return (
            <g key={b.id} className={`cp-run ${lv}`} role="button" tabIndex={tab ? 0 : -1} aria-label={nameOf(b)} aria-pressed={b.kind === sel} onClick={() => pick(b.kind)} onKeyDown={onKey(b.kind)}>
              <title>{nameOf(b)}</title>
              <rect className={`in-bar ${b.failed ? "neg" : ""} ${lv}${hollow ? " cp-hollow" : ""}`} x={x0} width={bw} y={Math.min(y, base - 1.5)} height={Math.max(1.5, base - y)} />
              <rect className="in-hit" x={x0 - 4} width={bw + 8} y={PAD.t} height={base - PAD.t} />
            </g>
          );
        })}
        {top && (
          <text className={`in-lb cp-top${focus != null ? " on" : ""}`} x={Math.min(X(top.t0) + 5, w - PAD.r - 4)} y={Math.max(PAD.t + 34, Y(top.cpu as number) - 5)} textAnchor={X(top.t0) > w - PAD.r - 160 ? "end" : "start"}>
            {top.kind} · {cpuFmt(top.cpu as number)} s
          </text>
        )}
      </svg>
    );
  }

  return (
    <div className="in-scope" ref={ref}>
      {nothing ? <div className="in-scope-empty">{empty}</div> : body}
      {legend && !nothing && <div className="in-legend">{legend}</div>}
    </div>
  );
}
