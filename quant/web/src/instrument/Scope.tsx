/**
 * The scope: the one figure a page is built around, drawn in the machine's language. It takes real values only
 * (points, the links that tie them, lines, bars and rules), lights the selection and what is tied to it, and dims
 * the rest. No mark is decorative: a link is a published value, a point is a row of the response.
 *
 *   <Scope ariaLabel="Return against volatility" x={{ label: "volatility", fmt: pct, log: true }} y={{ label: "return", fmt: pct, zero: true }}
 *          points={points} links={links} loom={0.6} sel={sel} onSelect={setSel} legend={<>…</>} />
 */
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { placeLabels, scale, webOf, type Axis, type LabelAsk } from "./geom";

export type Shape = "square" | "circle" | "diamond" | "tri";
export type Tone = "neg" | "dim" | "reads" | "feeds";

export interface ScopePoint {
  id: string;
  label: string;
  x: number;
  y: number;
  shape?: Shape;
  tone?: Tone;
  /** What a screen reader hears; the label when absent. */
  name?: string;
}
/** A tie between two points: `v` is its published value in [-1, 1] (a correlation, a weight). */
export interface ScopeLink {
  a: string;
  b: string;
  v: number;
}
export interface ScopeLine {
  id: string;
  label?: string;
  pts: [number, number][];
  tone?: Tone;
  dashed?: boolean;
  /** Selectable; a line that is only context (an axis of reference) is not. */
  pick?: boolean;
}
export interface ScopeBar {
  id?: string;
  x0: number;
  x1: number;
  y: number;
  tone?: Tone;
}
/** A rule across the plot at one x or one y, with its label: a threshold, a gate, a model's estimate. */
export interface ScopeMark {
  id: string;
  label: string;
  x?: number;
  y?: number;
  tone?: Tone;
  pick?: boolean;
}

export interface ScopeProps {
  ariaLabel: string;
  x: Axis;
  y: Axis;
  points?: ScopePoint[];
  links?: ScopeLink[];
  lines?: ScopeLine[];
  bars?: ScopeBar[];
  marks?: ScopeMark[];
  /** With nothing selected, links at least this strong are drawn faintly (the loom). Absent: none. */
  loom?: number;
  /** How a link's value is written beside a tied point. */
  linkFmt?: (v: number) => string;
  sel: string | null;
  onSelect: (id: string | null) => void;
  legend?: ReactNode;
  /** Shown instead of the plot when there is nothing to draw. */
  empty?: ReactNode;
}

const PAD = { l: 58, r: 28, t: 24, b: 44 };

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

function shapePath(shape: Shape, x: number, y: number, r: number): string {
  if (shape === "square") return `M${x - r} ${y - r}H${x + r}V${y + r}H${x - r}Z`;
  if (shape === "diamond") return `M${x} ${y - r * 1.4}L${x + r * 1.4} ${y}L${x} ${y + r * 1.4}L${x - r * 1.4} ${y}Z`;
  if (shape === "tri") return `M${x} ${y - r * 1.4}L${x + r * 1.3} ${y + r}L${x - r * 1.3} ${y + r}Z`;
  const k = r * 1.1;
  return `M${x - k} ${y}A${k} ${k} 0 1 0 ${x + k} ${y}A${k} ${k} 0 1 0 ${x - k} ${y}Z`;
}

/** A glyph of one shape, for a legend. */
export function ShapeKey({ shape }: { shape: Shape }) {
  return (
    <svg className="in-key" viewBox="0 0 10 10" aria-hidden="true">
      <path d={shapePath(shape, 5, 5, 3)} />
    </svg>
  );
}

const onKey = (fn: () => void) => (e: KeyboardEvent) => {
  if (e.key !== "Enter" && e.key !== " ") return;
  e.preventDefault();
  fn();
};

export function Scope({ ariaLabel, x, y, points = [], links = [], lines = [], bars = [], marks = [], loom, linkFmt, sel, onSelect, legend, empty }: ScopeProps) {
  const [ref, { w, h }] = useSize();
  const nothing = points.length + lines.length + bars.length === 0;

  const drawn = useMemo(() => {
    if (w < 120 || h < 120 || nothing) return null;
    const xs = [...points.map((p) => p.x), ...lines.flatMap((l) => l.pts.map((p) => p[0])), ...bars.flatMap((b) => [b.x0, b.x1]), ...marks.flatMap((m) => (m.x == null ? [] : [m.x]))];
    const ys = [...points.map((p) => p.y), ...lines.flatMap((l) => l.pts.map((p) => p[1])), ...bars.map((b) => b.y), ...(bars.length ? [0] : []), ...marks.flatMap((m) => (m.y == null ? [] : [m.y]))];
    const X = scale(xs, x, PAD.l, w - PAD.r, Math.max(3, Math.floor((w - PAD.l - PAD.r) / 90)));
    const Y = scale(ys, y, h - PAD.b, PAD.t, Math.max(3, Math.floor((h - PAD.t - PAD.b) / 44)));
    return { X, Y };
  }, [w, h, nothing, points, lines, bars, marks, x, y]);

  const web = useMemo(() => webOf(links, sel), [links, sel]);
  const known = useMemo(() => new Set<string>([...points.map((p) => p.id), ...lines.map((l) => l.id), ...marks.map((m) => m.id), ...bars.flatMap((b) => (b.id ? [b.id] : []))]), [points, lines, marks, bars]);
  // A selection this figure does not draw (a row that lives only in the ledger) dims nothing here.
  const focus = sel != null && known.has(sel) ? sel : null;

  const pick = (id: string) => onSelect(id === sel ? null : id);
  const level = (id: string | undefined): "on" | "web" | "off" | "" => (focus == null ? "" : id === focus ? "on" : id != null && web.has(id) ? "web" : "off");

  let body: ReactNode = null;
  if (drawn) {
    const { X, Y } = drawn;
    const at = new Map(points.map((p) => [p.id, [X(p.x), Y(p.y)] as const]));
    const asks: LabelAsk[] = points.map((p) => {
      const lv = level(p.id);
      return { id: p.id, x: X(p.x), y: Y(p.y), chars: p.label.length + (lv === "web" ? 6 : 0), rank: lv === "on" ? 0 : lv === "web" ? 1 : 2 };
    });
    const placed = placeLabels(asks, { l: PAD.l - 44, r: w - 4, t: 2, b: h - PAD.b + 2 });
    const order = [...points].sort((a, b) => Number(a.id === focus) - Number(b.id === focus));
    body = (
      <svg className="in-scope-svg" viewBox={`0 0 ${w} ${h}`} role="group" aria-label={ariaLabel}>
        {/* a press on empty ground clears the selection */}
        <rect className="in-ground" x={0} y={0} width={w} height={h} onClick={() => onSelect(null)} />
        {Y.ticks.map((t) => (
          <g key={`y${t}`} className={t === 0 ? "in-zero" : "in-grid"}>
            <line x1={PAD.l} x2={w - PAD.r} y1={Y(t)} y2={Y(t)} />
            <text className="in-ax" x={PAD.l - 8} y={Y(t) + 3} textAnchor="end">
              {y.fmt(t)}
            </text>
          </g>
        ))}
        {X.ticks.map((t) => (
          <g key={`x${t}`} className="in-tick">
            <line x1={X(t)} x2={X(t)} y1={h - PAD.b} y2={h - PAD.b + 5} />
            <text className="in-ax" x={X(t)} y={h - PAD.b + 17} textAnchor="middle">
              {x.fmt(t)}
            </text>
          </g>
        ))}
        <text className="in-ax" x={(PAD.l + w - PAD.r) / 2} y={h - PAD.b + 34} textAnchor="middle">
          {x.label}
        </text>
        <text className="in-ax" x={PAD.l} y={PAD.t - 9}>
          {y.label}
        </text>

        {bars.map((b, i) => {
          const x0 = X(b.x0);
          const x1 = X(b.x1);
          const y0 = Y(0);
          const y1 = Y(b.y);
          return <rect key={i} className={`in-bar ${b.tone ?? ""} ${level(b.id)}`} x={Math.min(x0, x1) + 0.5} width={Math.max(1, Math.abs(x1 - x0) - 1)} y={Math.min(y0, y1)} height={Math.abs(y1 - y0)} />;
        })}

        {links.map((l) => {
          const a = at.get(l.a);
          const b = at.get(l.b);
          if (!a || !b) return null;
          const inWeb = focus != null && (l.a === focus || l.b === focus);
          if (!inWeb && (loom == null || Math.abs(l.v) < loom)) return null;
          const o = inWeb ? 0.12 + 0.78 * Math.min(1, Math.abs(l.v)) : focus != null ? 0.03 : 0.11;
          return <line key={`${l.a}|${l.b}`} className={`in-link${l.v < 0 ? " neg" : ""}`} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} strokeOpacity={o} />;
        })}

        {lines.map((l) => {
          const d = l.pts.map((p, i) => `${i ? "L" : "M"}${X(p[0])} ${Y(p[1])}`).join("");
          const last = l.pts[l.pts.length - 1];
          // context (a line or rule that cannot be picked) is not the selection's to dim
          const lv = l.pick ? level(l.id) : web.has(l.id) || focus == null ? "" : "ctx";
          return (
            <g key={l.id} className={`in-line ${l.tone ?? ""} ${lv}${l.dashed ? " dashed" : ""}${l.pick ? " pick" : ""}`} {...(l.pick ? { role: "button", tabIndex: 0, "aria-label": l.label ?? l.id, "aria-pressed": l.id === sel, onClick: () => pick(l.id), onKeyDown: onKey(() => pick(l.id)) } : {})}>
              <path d={d} />
              {l.pick && <path className="in-hit" d={d} />}
              {l.label && last && (focus == null || lv !== "off") && (
                <text className="in-lb" x={X(last[0]) + 5} y={Y(last[1]) + 3}>
                  {l.label}
                </text>
              )}
            </g>
          );
        })}

        {marks.map((m) => {
          const lv = m.pick ? level(m.id) : "";
          const vertical = m.x != null;
          const px = vertical ? X(m.x!) : PAD.l;
          const py = vertical ? PAD.t : Y(m.y!);
          return (
            <g key={m.id} className={`in-mark ${m.tone ?? ""} ${lv}${m.pick ? " pick" : ""}`} {...(m.pick ? { role: "button", tabIndex: 0, "aria-label": m.label, "aria-pressed": m.id === sel, onClick: () => pick(m.id), onKeyDown: onKey(() => pick(m.id)) } : {})}>
              {vertical ? <line x1={px} x2={px} y1={PAD.t} y2={h - PAD.b} /> : <line x1={PAD.l} x2={w - PAD.r} y1={py} y2={py} />}
              {m.pick && (vertical ? <line className="in-hit" x1={px} x2={px} y1={PAD.t} y2={h - PAD.b} /> : <line className="in-hit" x1={PAD.l} x2={w - PAD.r} y1={py} y2={py} />)}
              {(focus == null || lv !== "off") && (
                <text className="in-lb" x={vertical ? px + 4 : w - PAD.r - 4} y={vertical ? PAD.t + 10 : py - 4} textAnchor={vertical ? "start" : "end"}>
                  {m.label}
                </text>
              )}
            </g>
          );
        })}

        {order.map((p) => {
          const [px, py] = at.get(p.id)!;
          const lv = level(p.id);
          const put = placed.get(p.id);
          const tie = lv === "web" ? web.get(p.id) : undefined;
          return (
            <g key={p.id} className={`in-pt ${p.tone ?? ""} ${lv}`} role="button" tabIndex={0} aria-label={p.name ?? p.label} aria-pressed={p.id === sel} onClick={() => pick(p.id)} onKeyDown={onKey(() => pick(p.id))}>
              {lv === "on" && <path className="in-halo" d={shapePath(p.shape ?? "circle", px, py, 6)} />}
              <path d={shapePath(p.shape ?? "circle", px, py, lv === "on" ? 6 : 4)} />
              <rect className="in-hit" x={px - 11} y={py - 11} width={22} height={22} />
              {put && (
                <text className="in-lb" x={put.x} y={put.y} textAnchor={put.anchor}>
                  {p.label}
                  {tie != null && linkFmt && <tspan className="in-tie"> {linkFmt(tie)}</tspan>}
                </text>
              )}
            </g>
          );
        })}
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
