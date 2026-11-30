/**
 * The Overview tab's controls (rebalancing, the hurdle Sharpe, the PSR confidence) and the request they make.
 * The page holds them so its reading and the tab ask POST /performance/analyze for the same thing, once.
 */
import { useMemo, useState } from "react";
import type { PortfolioIn } from "../../lib/types";
import type { Rebalance } from "./types";

export type Confidence = "0.9" | "0.95" | "0.99";

export interface OverviewSettings {
  rebalance: Rebalance;
  setRebalance: (r: Rebalance) => void;
  hurdle: number;
  setHurdle: (h: number) => void;
  conf: Confidence;
  setConf: (c: Confidence) => void;
}

export function useOverviewSettings(): OverviewSettings {
  const [rebalance, setRebalance] = useState<Rebalance>("monthly");
  const [hurdle, setHurdle] = useState(0);
  const [conf, setConf] = useState<Confidence>("0.95");
  return useMemo(() => ({ rebalance, setRebalance, hurdle, setHurdle, conf, setConf }), [rebalance, hurdle, conf]);
}

/** The body of POST /performance/analyze for a portfolio under these settings. */
export const overviewBody = (req: PortfolioIn, s: Pick<OverviewSettings, "rebalance" | "hurdle" | "conf">) => ({ ...req, rebalance: s.rebalance, sr_benchmark: s.hurdle, psr_confidence: Number(s.conf), top_drawdowns: 5 });

/** The body of POST /risk/decomposition the page's figure and the Optimize tab share. */
export const decompositionBody = (req: PortfolioIn) => ({ ...req, alpha: 0.99, cov_method: "sample" as const });
