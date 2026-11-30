/**
 * Risk's scope: the committed portfolio's daily returns as a histogram (share of days per bin, log scale), the fitted
 * normal and Student-t over it, and each model's VaR as a rule on the loss side. Pick a rule and it lights, its ES is
 * drawn beside it, and the bins wholly beyond it turn to the loss colour. Page-local because <Scope> gives every rule
 * a label at one height (nine models a fraction of a percent apart would overprint) and has no second rule for the
 * selection; it draws with the same `in-…` classes and the shared geometry.
 */
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { scale } from "../../instrument/geom";
import { beyond, lanes, type LossFigure } from "./model";
import "./risk.css";

const PAD = { l: 58, r: 28, t: 24, b: 44 };
const CHAR_W = 6.6;
const LANE_H = 12;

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

const onKey = (fn: () => void) => (e: KeyboardEvent) => {
  if (e.key !== "Enter" && e.key !== " ") return;
  e.preventDefault();
  fn();
};

export interface LossScopeProps {
  ariaLabel: string;
  figure: LossFigure;
  /** The x axis's label and its format (a return, as a fraction). */
  xLabel: string;
  xFmt: (v: number) => string;
  /** The share axis's label and format. */
  yLabel: string;
  yFmt: (v: number) => string;
  /** A rule's label, and what a screen reader hears for it. */
  labelOf: (id: string) => string;
  nameOf: (id: string) => string;
  /** The rules are one-day losses, so the bins beyond the selected one are days that lost more. */
  tail: boolean;
  sel: string | null;
  onSelect: (id: string | null) => void;
  legend?: ReactNode;
  empty?: ReactNode;
}

export function LossScope({ ariaLabel, figure, xLabel, xFmt, yLabel, yFmt, labelOf, nameOf, tail, sel, onSelect, legend, empty }: LossScopeProps) {
  const [ref, { w, h }] = useSize();
  const nothing = figure.bars.length === 0 || !figure.yDomain;

  const drawn = useMemo(() => {
    if (w < 120 || h < 120 || nothing || !figure.yDomain) return null;
    const xs = [...figure.bars.flatMap((b) => [b.x0, b.x1]), ...figure.rules.flatMap((r) => (r.es == null ? [r.x] : [r.x, -r.es]))];
    const X = scale(xs, { label: xLabel, fmt: xFmt }, PAD.l, w - PAD.r, Math.max(3, Math.floor((w - PAD.l - PAD.r) / 90)));
    const Y = scale([], { label: yLabel, fmt: yFmt, log: true, domain: figure.yDomain }, h - PAD.b, PAD.t);
    return { X, Y };
  }, [w, h, nothing, figure, xLabel, xFmt, yLabel, yFmt]);

  const on = sel != null ? (figure.rules.find((r) => r.id === sel) ?? null) : null;
  const pick = (id: string) => onSelect(id === sel ? null : id);

  let body: ReactNode = null;
  if (drawn && figure.yDomain) {
    const { X, Y } = drawn;
    const floor = h - PAD.b;
    const lo = figure.yDomain[0];
    const path = (pts: [number, number][]) => {
      let d = "";
      let pen = false;
      for (const [x, y] of pts) {
        if (y < lo) {
          pen = false;
          continue;
        }
        d += `${pen ? "L" : "M"}${X(x)} ${Y(y)}`;
        pen = true;
      }
      return d;
    };
    const lane = lanes(figure.rules.map((r) => ({ id: r.id, x: X(r.x) + 4, w: labelOf(r.id).length * CHAR_W })));
    const esX = on && on.es != null ? X(-on.es) : null;
    const dim = on ? " off" : "";
    body = (
      <svg className="in-scope-svg" viewBox={`0 0 ${w} ${h}`} role="group" aria-label={ariaLabel}>
        <rect className="in-ground" x={0} y={0} width={w} height={h} onClick={() => onSelect(null)} />
        {Y.ticks.map((t) => (
          <g key={`y${t}`} className="in-grid">
            <line x1={PAD.l} x2={w - PAD.r} y1={Y(t)} y2={Y(t)} />
            <text className="in-ax" x={PAD.l - 8} y={Y(t) + 3} textAnchor="end">
              {yFmt(t)}
            </text>
          </g>
        ))}
        {X.ticks.map((t) => (
          <g key={`x${t}`} className="in-tick">
            <line x1={X(t)} x2={X(t)} y1={floor} y2={floor + 5} />
            <text className="in-ax" x={X(t)} y={floor + 17} textAnchor="middle">
              {xFmt(t)}
            </text>
          </g>
        ))}
        <text className="in-ax" x={(PAD.l + w - PAD.r) / 2} y={floor + 34} textAnchor="middle">
          {xLabel}
        </text>
        <text className="in-ax" x={PAD.l} y={PAD.t - 9}>
          {yLabel}
        </text>

        {figure.bars.map((b) => {
          const x0 = X(b.x0);
          const x1 = X(b.x1);
          const top = Y(b.share);
          const past = on != null && tail && beyond(b, on.var);
          return <rect key={b.x0} className={`in-bar${past ? " neg" : dim}`} x={x0 + 0.5} width={Math.max(1, x1 - x0 - 1)} y={top} height={Math.max(0, floor - top)} />;
        })}

        {figure.normal.length > 1 && (
          <g className={`in-line dim${dim}`}>
            <path d={path(figure.normal)} />
          </g>
        )}
        {figure.student.length > 1 && (
          <g className={`in-line dim dashed${dim}`}>
            <path d={path(figure.student)} />
          </g>
        )}

        {figure.rules.map((r) => {
          const px = X(r.x);
          const lit = on?.id === r.id;
          const lv = on == null ? "" : lit ? " on" : " off";
          return (
            <g key={r.id} className={`in-mark pick${lv}`} role="button" tabIndex={0} aria-label={nameOf(r.id)} aria-pressed={lit} onClick={() => pick(r.id)} onKeyDown={onKey(() => pick(r.id))}>
              <line x1={px} x2={px} y1={PAD.t} y2={floor} />
              <line className="in-hit" x1={px} x2={px} y1={PAD.t} y2={floor} />
              {(on == null || lit) && (
                <text className="in-lb" x={px + 4} y={PAD.t + 10 + (lit ? 0 : (lane.get(r.id) ?? 0)) * LANE_H}>
                  {labelOf(r.id)}
                  {lit && " VaR"}
                </text>
              )}
            </g>
          );
        })}
        {on && esX != null && (
          <g className="in-mark on rk-es">
            <line x1={esX} x2={esX} y1={PAD.t} y2={floor} />
            <text className="in-lb" x={esX - 4 - 2 * CHAR_W < PAD.l ? esX + 4 : esX - 4} y={PAD.t + 10 + LANE_H} textAnchor={esX - 4 - 2 * CHAR_W < PAD.l ? "start" : "end"}>
              ES
            </text>
          </g>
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
