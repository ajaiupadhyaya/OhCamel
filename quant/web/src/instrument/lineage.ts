/**
 * Where a thing sits in the machine: what writes it and what reads it, from `GET /api/machine` (the same response
 * the front page draws). Every page's reading ends with this, so each number can be followed back to its source
 * and forward to what it feeds. Nothing here is typed in: a node the graph does not carry has no lineage.
 */
import { useMemo } from "react";
import { useApiQuery } from "../lib/query";
import type { MachineOut, MNode } from "../pages/machine/types";

export interface Lineage {
  node: MNode;
  /** What feeds it, one hop up (the job that writes a series, the series a job reads). */
  reads: MNode[];
  /** What it feeds, one hop down. */
  feeds: MNode[];
  /** Roster strategies that trade it (series only). */
  strategies: MNode[];
  /** The other warehouse tracks kept for the same ticker (series only): "minute", "options", "filings". */
  tracks: string[];
}

interface Index {
  byId: Map<string, number>;
  up: number[][];
  down: number[][];
  trades: Map<string, MNode[]>;
}

const cache = new WeakMap<MachineOut, Index>();

function indexOf(out: MachineOut): Index {
  const had = cache.get(out);
  if (had) return had;
  const n = out.nodes.length;
  const byId = new Map(out.nodes.map((node, i) => [node.id, i]));
  const up: number[][] = Array.from({ length: n }, () => []);
  const down: number[][] = Array.from({ length: n }, () => []);
  for (const e of out.edges) {
    const [a, b] = e;
    if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0 || a >= n || b >= n) continue;
    if (!down[a].includes(b)) down[a].push(b);
    if (!up[b].includes(a)) up[b].push(a);
  }
  const trades = new Map<string, MNode[]>();
  for (const node of out.nodes) {
    if (node.k !== "strategy" || !Array.isArray(node.m.symbols)) continue;
    for (const s of node.m.symbols) {
      if (typeof s !== "string") continue;
      const list = trades.get(s) ?? [];
      list.push(node);
      trades.set(s, list);
    }
  }
  const ix = { byId, up, down, trades };
  cache.set(out, ix);
  return ix;
}

const TRACKS: [string, string][] = [
  ["m:", "minute"],
  ["o:", "options"],
  ["s:", "filings"],
];

/** The lineage of node `id`, or null when the graph has no such node. */
export function lineageOf(out: MachineOut, id: string): Lineage | null {
  const ix = indexOf(out);
  const i = ix.byId.get(id);
  if (i == null) return null;
  const node = out.nodes[i];
  const ticker = id.startsWith("d:") ? id.slice(2) : null;
  return {
    node,
    reads: ix.up[i].map((k) => out.nodes[k]),
    feeds: ix.down[i].map((k) => out.nodes[k]),
    strategies: ticker ? (ix.trades.get(ticker) ?? []) : [],
    tracks: ticker ? TRACKS.filter(([p]) => ix.byId.has(p + ticker)).map(([, word]) => word) : [],
  };
}

/** The machine node id of a daily series, a job, a product. */
export const nodeId = {
  ticker: (t: string) => `d:${t}`,
  fred: (id: string) => `f:${id}`,
  job: (kind: string) => `j:${kind}`,
  product: (kind: string) => `p:${kind}`,
};

/** The graph, read once and shared with the front page's cache. */
export function useMachineGraph() {
  return useApiQuery<MachineOut>("/machine", undefined, { staleTime: 300_000 });
}

/** The lineage of `id`: `undefined` while the graph loads, `null` when it failed or has no such node. */
export function useLineage(id: string | null | undefined): { lineage: Lineage | null | undefined; asof: string | undefined } {
  const q = useMachineGraph();
  const lineage = useMemo(() => (id && q.data ? lineageOf(q.data, id) : null), [q.data, id]);
  return { lineage: q.isLoading ? undefined : lineage, asof: q.data?.asof };
}

/** The link that opens a node on the machine, with its reading. */
export const machineHref = (id: string): string => `/?sel=${encodeURIComponent(id)}&tab=read`;
