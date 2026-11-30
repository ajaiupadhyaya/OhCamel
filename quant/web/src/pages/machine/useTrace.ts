/**
 * The test as it runs (trace.ts writes it): one route lit a stop at a time, the camera on each stop, and the step's
 * words in the side panel. It moves on by itself after time enough to read a step, unless it is paused or the visitor
 * asked for reduced motion, in which case each step waits to be asked. Its route and words are fixed when it starts,
 * so a newer read of the machine does not rewrite a caption under the reader.
 *
 * Like the replay, it is not in the address: it is something the page is doing, not somewhere the page is.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { ReadingCtx } from "./prose";
import type { SceneApi } from "./scene";
import { holdMs, subjectName, traceRoute, traceSteps, traceSubject, traceWeb } from "./trace";
import type { TraceRoute, TraceStep } from "./trace";
import type { GraphIndex } from "./web";

export interface TraceRun {
  /** The followed series, as the page names it. */
  who: string;
  route: TraceRoute;
  steps: TraceStep[];
  /** The step shown, an index into `steps`. */
  at: number;
  paused: boolean;
}

export interface TraceApi {
  run: TraceRun | null;
  /** How long the step shown stays before the next, in milliseconds; null when it waits to be asked. */
  hold: number | null;
  /** Start the test on the series `sel` names, or the usual one; false when the machine has no series to follow. */
  start(sel: string | null, ctx: ReadingCtx): boolean;
  stop(): void;
  go(at: number): void;
  pause(paused: boolean): void;
}

export function useTrace(scene: SceneApi | null, gi: GraphIndex, reducedMotion: boolean): TraceApi {
  const [run, setRun] = useState<TraceRun | null>(null);
  const latest = useRef({ scene, gi, reducedMotion });
  useEffect(() => {
    latest.current = { scene, gi, reducedMotion };
  });

  const stop = useCallback(() => {
    latest.current.scene?.setTrace(null);
    setRun(null);
  }, []);

  const start = useCallback((sel: string | null, ctx: ReadingCtx): boolean => {
    const { gi: graph, scene: s, reducedMotion: still } = latest.current;
    const subject = traceSubject(graph, sel);
    const route = subject === null ? null : traceRoute(graph, subject);
    if (!s || subject === null || !route) return false;
    setRun({ who: subjectName(graph, subject), route, steps: traceSteps(graph, route, ctx), at: 0, paused: still });
    return true;
  }, []);

  const go = useCallback((at: number) => {
    setRun((r) => (r === null ? r : { ...r, at: Math.max(0, Math.min(r.steps.length - 1, Math.trunc(at))) }));
  }, []);
  const pause = useCallback((paused: boolean) => {
    setRun((r) => (r === null ? r : { ...r, paused }));
  }, []);

  // the step shown is what the scene lights and where the camera goes
  const step = run === null ? null : run.steps[run.at];
  const path = run?.route.path;
  useEffect(() => {
    if (!scene || !step || !path) return;
    scene.setTrace(traceWeb(path, step.stop));
    scene.focus(step.node, step.node === null ? "overview" : "node");
  }, [scene, step, path]);

  // it moves on by itself, until the last step
  const last = run !== null && run.at === run.steps.length - 1;
  const hold = step && run && !run.paused && !last ? holdMs(step) : null;
  useEffect(() => {
    if (hold === null) return;
    const t = window.setTimeout(() => setRun((r) => (r === null || r.paused ? r : { ...r, at: Math.min(r.steps.length - 1, r.at + 1) })), hold);
    return () => clearTimeout(t);
  }, [hold, step]);

  // a new scene has no route lit in it, a graph of another shape has other stops, and leaving the page ends the test
  useEffect(() => stop, [scene, stop]);

  return { run, hold, start, stop, go, pause };
}
