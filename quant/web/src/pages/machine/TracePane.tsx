/**
 * The test in the side panel: the button that starts it, and, while it runs, the step it stands on: what the thing
 * is, what it did and why it is there, with back, pause and next. The words come from trace.ts as segments and leave
 * as text.
 */
import type { CSSProperties } from "react";
import { Segs } from "./Segs";
import type { TraceRun } from "./useTrace";

export interface TraceBarProps {
  /** The series the test would follow, as the page names it; null when the machine has none. */
  who: string | null;
  onStart(): void;
}

/** The way in: one button, above the tabs, that says what it will do. */
export function TraceBar({ who, onStart }: TraceBarProps) {
  return (
    <div className="mx-test">
      <button type="button" className="mx-test-go" disabled={who === null} onClick={onStart}>
        ▶ Run a test
      </button>
      <span>{who === null ? "The machine has no data series to follow." : `Follow ${who} from the outside world to the book, a stop at a time.`}</span>
    </div>
  );
}

export interface TracePaneProps {
  run: TraceRun;
  /** How long this step stays, in milliseconds; null when it waits. */
  hold: number | null;
  has(id: string): boolean;
  onSelect(id: string): void;
  onGo(at: number): void;
  onPause(paused: boolean): void;
  onStop(): void;
  onAgain(): void;
}

export function TracePane({ run, hold, has, onSelect, onGo, onPause, onStop, onAgain }: TracePaneProps) {
  const step = run.steps[run.at];
  const last = run.at === run.steps.length - 1;
  return (
    <section className="mx-trace" aria-label={`The test: following ${run.who}`}>
      <div className="mx-trace-top">
        <span className="mx-trace-name">Test · {run.who}</span>
        <span className="mx-dots" aria-hidden="true">
          {run.steps.map((s, k) => (
            <i key={s.key} className={k === run.at ? "on" : k < run.at ? "done" : undefined} />
          ))}
        </span>
        <button type="button" className="mx-trace-x" onClick={onStop}>
          end test
        </button>
      </div>
      {/* keyed by the step, so the bar starts again with each one */}
      <i key={`${step.key}:${hold ?? "held"}`} className={hold === null ? "mx-trace-bar held" : "mx-trace-bar"} style={{ "--hold": `${hold ?? 0}ms` } as CSSProperties} aria-hidden="true" />
      <div className="mx-pane mx-trace-body" aria-live="polite">
        <p className="mx-trace-kicker">{step.kicker}</p>
        <h2>{step.title}</h2>
        <dl className="mx-trace-rows">
          {step.rows.map(([label, text]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>
                <Segs segs={text} has={has} onSelect={onSelect} />
              </dd>
            </div>
          ))}
        </dl>
        <div className="mx-tnav">
          <button type="button" disabled={run.at === 0} onClick={() => onGo(run.at - 1)}>
            ← back
          </button>
          {last ? (
            <button type="button" onClick={onAgain}>
              ↻ run it again
            </button>
          ) : (
            <button type="button" aria-pressed={run.paused} onClick={() => onPause(!run.paused)}>
              {run.paused ? "▶ play" : "❚❚ pause"}
            </button>
          )}
          {last ? (
            <button type="button" onClick={onStop}>
              done ✓
            </button>
          ) : (
            <button type="button" onClick={() => onGo(run.at + 1)}>
              next →
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
