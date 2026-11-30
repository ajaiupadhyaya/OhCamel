/**
 * INDICES: one Figure per headline instrument; pressing it selects the instrument on the page. Ticker in Archivo
 * caps, the close in Plex Mono, the period change signed (gains ink, losses --signal; a level
 * such as the VIX keeps its change in ink), a 6-month trace. A failed read says UNAVAILABLE.
 */
import { Sparkline } from "../../components";
import { fmtNum, fmtSignedPct, signClass } from "../../lib/format";
import { selClass } from "../../instrument";
import type { OverviewRow, PeriodKey } from "./data";
import { useMarketsSel } from "./sel";

export function IndexFigure({ row, period, periodLabel, level }: { row: OverviewRow; period: PeriodKey; periodLabel: string; level?: boolean }) {
  const r = row[period] as number | null | undefined;
  const { sel, peers, pick } = useMarketsSel();
  if (row.error) {
    return (
      <div className="oc-stat mk-fig mk-fig-off" title={row.error}>
        <div className="oc-stat-label">{row.ticker}</div>
        <div className="mk-fig-value num">—</div>
        <div className="mk-fig-foot num">UNAVAILABLE</div>
        <div className="mk-fig-name">{row.name}</div>
      </div>
    );
  }
  return (
    <button type="button" data-sel className={`oc-stat mk-fig ${selClass(sel, row.ticker, peers)}`} aria-pressed={sel === row.ticker} onClick={() => pick(row.ticker)}>
      <div className="oc-stat-label">{row.ticker}</div>
      <div className="mk-fig-value num">{fmtNum(row.last, 2)}</div>
      <div className="mk-fig-foot num">
        <span className={level ? "" : signClass(r)}>{fmtSignedPct(r)}</span> {periodLabel}
      </div>
      <div className="mk-fig-name">{row.name}</div>
      <Sparkline className="mk-fig-spark" values={row.sparkline?.values ?? []} width={120} height={24} area={false} strokeWidth={1.25} color={level ? "var(--ink)" : undefined} />
    </button>
  );
}
