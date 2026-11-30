/**
 * The page grammar the machine's language gives every tab (2026-11-29, the owner's layout "C"):
 *
 *   - a band pinned under the nav: the page's one figure (a <Scope>) and, beside it, the reading;
 *   - below it the ledger: everything the page showed before, in full.
 *
 * Select anything, in the figure or in the ledger, and it lights everywhere while the rest dims (`.has-sel`); the
 * reading then says what that thing is and did, from the response, and where it sits in the machine.
 *
 *   <Instrument selected={sel != null} scope={<Scope … />} rail={<Rail>…</Rail>}>
 *     …the page's cells…
 *   </Instrument>
 */
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { machineHref, useLineage, type Lineage as LineageT } from "./lineage";

export function Instrument({ scope, rail, selected, children }: { scope: ReactNode; rail: ReactNode; selected: boolean; children?: ReactNode }) {
  return (
    <div className={`in-root${selected ? " has-sel" : ""}`}>
      <div className="in-band">
        <div className="in-band-scope">{scope}</div>
        <aside className="in-band-rail" aria-label="Reading" aria-live="polite">
          {rail}
        </aside>
      </div>
      <div className="in-ledger">{children}</div>
    </div>
  );
}

export function Rail({ children }: { children: ReactNode }) {
  return <div className="in-rail">{children}</div>;
}

/** The id line and the plain name: `series · d:XLK · S&P 500 sectors`, then "Technology". */
export function RailHead({ id, title, children }: { id: ReactNode; title: ReactNode; children?: ReactNode }) {
  return (
    <header className="in-rail-head">
      <div className="in-idline">{id}</div>
      <h2>{title}</h2>
      {children}
    </header>
  );
}

export interface Figure {
  label: ReactNode;
  value: ReactNode;
  tone?: "neg";
  /** The figure the page's control currently points at. */
  current?: boolean;
}

/** A row of figures in boxes: three large ones, or a strip of small ones (`small`). */
export function Figures({ items, small }: { items: Figure[]; small?: boolean }) {
  return (
    <dl className={`in-figs${small ? " small" : ""}`} style={{ "--n": items.length } as React.CSSProperties}>
      {items.map((f, i) => (
        <div key={i} className={f.current ? "cur" : undefined}>
          <dt>{f.label}</dt>
          <dd className={`num${f.tone ? ` ${f.tone}` : ""}`}>{f.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function RailSection({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <section className="in-rail-sect">
      <h3>{title}</h3>
      {children}
    </section>
  );
}

/** The reading: paragraphs written from the response. A falsy entry is skipped, so a missing value drops its sentence. */
export function Reading({ title = "Reading", paras: given }: { title?: ReactNode; paras: ReactNode[] }) {
  const paras = given.filter(Boolean);
  if (!paras.length) return null;
  return (
    <RailSection title={title}>
      {paras.map((p, i) => (
        <p key={i}>{p}</p>
      ))}
    </RailSection>
  );
}

export interface Chip {
  key: string;
  label: ReactNode;
  /** A value shown after the label, dim (a correlation, a count). */
  note?: ReactNode;
  tone?: "reads" | "feeds";
  onClick?: () => void;
  to?: string;
  title?: string;
}

export function Chips({ items, label }: { items: Chip[]; label?: string }) {
  if (!items.length) return null;
  return (
    <div className="in-chips" role={label ? "group" : undefined} aria-label={label}>
      {items.map((c) => {
        const body = (
          <>
            {c.label}
            {c.note != null && <em>{c.note}</em>}
          </>
        );
        const cls = `in-chip${c.tone ? ` ${c.tone}` : ""}`;
        if (c.to)
          return (
            <Link key={c.key} className={cls} to={c.to} title={c.title}>
              {body}
            </Link>
          );
        if (c.onClick)
          return (
            <button key={c.key} type="button" className={cls} onClick={c.onClick} title={c.title}>
              {body}
            </button>
          );
        return (
          <span key={c.key} className={cls} title={c.title}>
            {body}
          </span>
        );
      })}
    </div>
  );
}

/** What the system says about its own data: the response's notes, verbatim. */
export function Caveats({ notes, title = "What the system says about this data" }: { notes: readonly string[] | undefined; title?: ReactNode }) {
  if (!notes?.length) return null;
  return (
    <RailSection title={title}>
      {notes.map((n, i) => (
        <div key={i} className="in-caveat">
          {n}
        </div>
      ))}
    </RailSection>
  );
}

/** The source and the method, small, last: `lines` are "label: text" pairs from the response. */
export function Method({ source, lines }: { source?: ReactNode; lines?: [string, ReactNode][] }) {
  if (!source && !lines?.length) return null;
  return (
    <div className="in-method">
      {source && <div>{source}</div>}
      {lines?.map(([k, v]) => (
        <div key={k}>
          {k}: {v}
        </div>
      ))}
    </div>
  );
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const KIND_WORD: Record<string, [string, string]> = {
  job: ["job", "jobs"],
  series: ["series", "series"],
  product: ["product", "products"],
  result: ["result", "results"],
  strategy: ["strategy", "strategies"],
  feed: ["feed", "feeds"],
  limit: ["limit", "limits"],
  book: ["book", "books"],
  kill: ["kill switch", "kill switches"],
};

function counts(nodes: LineageT["reads"]): string {
  const by = new Map<string, number>();
  for (const n of nodes) by.set(n.k, (by.get(n.k) ?? 0) + 1);
  return [...by].map(([k, n]) => plural(n, ...(KIND_WORD[k] ?? [k, `${k}s`]))).join(", ");
}

const MOST = 14;
const chipsOf = (nodes: LineageT["reads"], tone: "reads" | "feeds"): Chip[] => {
  const shown: Chip[] = nodes.slice(0, MOST).map((n) => ({ key: n.id, label: n.n || n.l, tone, to: machineHref(n.id), title: `${n.k} · ${n.id}` }));
  if (nodes.length > MOST) shown.push({ key: "more", label: `+${nodes.length - MOST} more`, tone });
  return shown;
};

/**
 * "In the machine": what the node reads and feeds, one hop each way, as links that open it on the front page. `id`
 * is a machine node id (`d:XLK`, `p:risk.mc_atlas`). While the graph loads nothing is drawn; a node the graph does
 * not carry says so instead of inventing lineage.
 */
export function Lineage({ id, what }: { id: string; what?: string }) {
  const { lineage } = useLineage(id);
  if (lineage === undefined) return null;
  if (lineage === null)
    return (
      <RailSection title="In the machine">
        <p className="in-dim">The machine's graph has no node for {what ?? id}, so its lineage is not shown.</p>
      </RailSection>
    );
  const { reads, feeds, strategies, tracks, node } = lineage;
  const isSeries = node.k === "series";
  return (
    <RailSection title="In the machine">
      <p>
        {isSeries && <>The warehouse keeps daily bars{tracks.length ? `, ${tracks.join(" and ")}` : ""} for it. </>}
        {reads.length ? <>It reads {counts(reads)}. </> : null}
        {feeds.length ? <>{isSeries ? `${plural(feeds.length, "job reads", "jobs read")} it directly` : `It feeds ${counts(feeds)}`}. </> : <>Nothing reads it directly. </>}
        {isSeries && (strategies.length ? <>{plural(strategies.length, "roster strategy trades", "roster strategies trade")} it.</> : <>No roster strategy trades it.</>)}
      </p>
      {reads.length > 0 && (
        <>
          <div className="in-idline reads">reads</div>
          <Chips items={chipsOf(reads, "reads")} label="Reads" />
        </>
      )}
      {feeds.length > 0 && (
        <>
          <div className="in-idline feeds">feeds</div>
          <Chips items={chipsOf(feeds, "feeds")} label="Feeds" />
        </>
      )}
      {strategies.length > 0 && (
        <>
          <div className="in-idline">traded by</div>
          <Chips items={strategies.slice(0, MOST).map((s) => ({ key: s.id, label: s.n || s.l, to: machineHref(s.id) }))} label="Traded by" />
        </>
      )}
      <p className="in-open">
        <Link to={machineHref(node.id)}>Open on the machine →</Link>
      </p>
    </RailSection>
  );
}

/** The range bar: where `value` sits between `lo` and `hi`. */
export function RangeBar({ lo, hi, value, loLabel, hiLabel }: { lo: number; hi: number; value: number; loLabel?: ReactNode; hiLabel?: ReactNode }) {
  const pos = hi > lo ? Math.max(0, Math.min(1, (value - lo) / (hi - lo))) : 0.5;
  return (
    <div className="in-range num">
      {loLabel != null && <span>{loLabel}</span>}
      <span className="in-range-bar" style={{ "--pos": `${Math.round(pos * 100)}%` } as React.CSSProperties}>
        <span />
      </span>
      {hiLabel != null && <span>{hiLabel}</span>}
    </div>
  );
}
