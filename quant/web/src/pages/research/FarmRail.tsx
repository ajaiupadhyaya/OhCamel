/**
 * Research's reading: with a farm cell selected, what it is, how it scored against the charter's gates, where it
 * ranks and where it sits in the machine; with nothing selected, the farm's run in a few sentences. Every number is
 * interpolated from the farm.sweep artifact; the thresholds are ./derive's CHARTER.
 */
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Caveats, Chips, Figures, Lineage, Method, Rail, RailHead, RailSection, Reading, lineageOf, nodeId, useMachineGraph } from "../../instrument";
import { KINDS, type Manifest } from "../../lib/artifacts";
import { fmtDate, fmtNum, fmtPct } from "../../lib/format";
import { reasonCode } from "../../lib/reasons";
import { CHARTER, GATE_CODE, failedGates, paramsText, pboHigh } from "./derive";
import { bestByDsr, cellNode, gateCounts, rankByDsr, tally, universeWords, type FarmPick } from "./model";
import type { FarmBoardRow, FarmCellRow } from "./types";
import type { FarmData } from "./useFarm";

const finite = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const words = (a: string[]) => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}`);
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const under = (v: number | null | undefined, gate: number) => (finite(v) && v < gate ? ("neg" as const) : undefined);

/** What the artifact records about itself: its notes and its survivorship statement, verbatim. */
function caveatsOf(m: Manifest | null): string[] {
  return [...(m?.notes ?? []), ...(m?.survivorship ? [m.survivorship] : [])];
}

function sourceLine(m: Manifest | null): ReactNode {
  if (!m) return undefined;
  const src = [...new Set((m.provenance ?? []).map((p) => p.source).filter(Boolean))];
  return `${m.kind} · ${m.id}${m.data_asof ? ` · data as of ${fmtDate(m.data_asof)}` : ""}${src.length ? ` · sources ${src.join(", ")}` : ""}`;
}

function methodLines(m: Manifest | null, costs: string): [string, ReactNode][] {
  const lines: [string, ReactNode][] = [];
  if (m?.verdict) lines.push(["farm verdict", `${m.verdict}${m.verdict_detail ? ` · ${m.verdict_detail}` : ""}`]);
  if (m?.finished_at) lines.push(["finished", fmtDate(m.finished_at)]);
  if (m?.engine) lines.push(["engine", m.engine]);
  lines.push(["costs", costs]);
  return lines;
}

/** `<Lineage>` only when the machine's graph carries the node: a cell the graph does not draw has no lineage here. */
function CellLineage({ cell }: { cell: Pick<FarmCellRow, "strategy" | "universe" | "cell_id"> }) {
  const graph = useMachineGraph();
  const id = cellNode(cell);
  if (!graph.data || !lineageOf(graph.data, id)) return null;
  return <Lineage id={id} what={cell.cell_id} />;
}

function ToFarm({ onFarm, sel }: { onFarm: boolean; sel?: string }) {
  if (onFarm) return null;
  const search = new URLSearchParams({ view: "farm", ...(sel ? { sel } : {}) }).toString();
  return (
    <p className="in-open">
      <Link to={{ search: `?${search}` }}>Open the farm's leaderboard →</Link>
    </p>
  );
}

function BoardReading({ row: r, cell, farm, nameOf, costs, onFarm }: { row: FarmBoardRow; cell: FarmCellRow | undefined; farm: FarmData; nameOf: (k: string) => string; costs: string; onFarm: boolean }) {
  const rank = rankByDsr(farm.board, r.cell_id);
  const failed = failedGates(r.detail).map((g) => GATE_CODE[g] ?? g.toUpperCase());
  const high = pboHigh(r.detail) || (finite(r.pbo) && r.pbo > CHARTER.pboHigh);
  const name = nameOf(r.strategy);
  const pickText = paramsText(r.selected_params);
  return (
    <Rail>
      <RailHead id={`cell · ${cellNode(r)} · ${KINDS.farm}`} title={`${name} on ${universeWords(r.universe)}`} />
      <Figures
        items={[
          { label: "Sharpe OOS", value: fmtNum(r.oos_sharpe_ann, 2), tone: finite(r.oos_sharpe_ann) && r.oos_sharpe_ann < 0 ? "neg" : undefined },
          { label: "DSR", value: fmtNum(r.dsr_farm, 2), tone: under(r.dsr_farm, CHARTER.dsr) },
          { label: "PSR", value: fmtNum(r.psr, 2), tone: under(r.psr, CHARTER.psr) },
        ]}
      />
      <Figures
        small
        items={[
          { label: "PBO", value: fmtNum(r.pbo, 2) },
          { label: "SPA p", value: fmtNum(r.spa_p, 3), tone: finite(r.spa_p) && r.spa_p > CHARTER.spa ? "neg" : undefined },
          { label: "Holdout", value: fmtPct(r.holdout_return, 1, { signed: true }), tone: finite(r.holdout_return) && r.holdout_return <= 0 ? "neg" : undefined },
          { label: "Boot lo", value: fmtNum(r.boot_lo5, 2), tone: finite(r.boot_lo5) && r.boot_lo5 <= 0 ? "neg" : undefined },
          { label: "Variants", value: finite(r.n_combos) ? fmtNum(r.n_combos, 0) : "—" },
        ]}
      />
      <Reading
        paras={[
          <>
            <b>{name}</b> on the {universeWords(r.universe)} universe is one cell of the strategy farm.
            {finite(r.n_combos) && <> The farm swept {plural(r.n_combos, "variant", "variants")} of it and chose among them walk-forward.</>}
            {r.selected_params && <> The pick was {pickText.toLowerCase()}.</>}
          </>,
          finite(r.oos_sharpe_ann) && (
            <>
              Out of sample its Sharpe was <b>{fmtNum(r.oos_sharpe_ann, 2)}</b> a year.
              {finite(r.psr) && <> The probability that its true Sharpe is above zero (PSR) is {fmtNum(r.psr, 2)}.</>}
              {finite(r.dsr_farm) && (
                <>
                  {" "}
                  Deflated by every trial the farm has ever run (DSR) it is <b>{fmtNum(r.dsr_farm, 2)}</b>, {r.dsr_farm >= CHARTER.dsr ? "at or above" : "below"} the gate of {fmtNum(CHARTER.dsr, 2)}.
                </>
              )}
            </>
          ),
          finite(r.pbo) && (
            <>
              The chance that the sweep's pick is an overfit (PBO) is {fmtNum(r.pbo, 2)}
              {high ? ", which the farm marks high" : ""}.{finite(r.holdout_return) && <> Its holdout return was {fmtPct(r.holdout_return, 1, { signed: true })}.</>}
            </>
          ),
          <>
            Its verdict is <b>{r.verdict}</b>.{failed.length > 0 && <> It failed {words(failed)}.</>}
            {rank && (
              <>
                {" "}
                It ranks <b>{rank.rank}</b> of {rank.of} cells by deflated Sharpe.
              </>
            )}
          </>,
          (r.data_asof || r.ran_at) && (
            <>
              {r.data_asof && <>Its data runs to {fmtDate(r.data_asof)}. </>}
              {r.ran_at && <>It last ran on {fmtDate(r.ran_at)}.</>}
            </>
          ),
          cell?.status && cell.status !== "ok" && <>The cells table lists it as {cell.status}.</>,
        ]}
      />
      {r.detail && (
        <RailSection title="Gates, as the artifact wrote them">
          <p className="num">{r.detail}</p>
        </RailSection>
      )}
      <ToFarm onFarm={onFarm} sel={r.cell_id} />
      <CellLineage cell={r} />
      <Caveats notes={caveatsOf(farm.manifest)} title="What the farm says about itself" />
      <Method source={sourceLine(farm.manifest)} lines={methodLines(farm.manifest, costs)} />
    </Rail>
  );
}

function SkippedReading({ cell: c, farm, nameOf, costs, onFarm }: { cell: FarmCellRow; farm: FarmData; nameOf: (k: string) => string; costs: string; onFarm: boolean }) {
  const name = nameOf(c.strategy);
  return (
    <Rail>
      <RailHead id={`cell · ${cellNode(c)} · ${KINDS.farm}`} title={`${name} on ${universeWords(c.universe)}`} />
      <Reading
        paras={[
          <>
            <b>{name}</b> on the {universeWords(c.universe)} universe is a cell of the strategy farm with no row on the leaderboard: its status is <b>{c.status}</b>, so it has no Sharpe, no verdict and no place in the figure above.
          </>,
          c.reason && (
            <>
              The farm's reason ({reasonCode(c.reason).toLowerCase()}): {c.reason}
            </>
          ),
          c.ran_at && <>The farm last visited it on {fmtDate(c.ran_at)}.</>,
        ]}
      />
      <ToFarm onFarm={onFarm} sel={c.cell_id} />
      <CellLineage cell={c} />
      <Caveats notes={caveatsOf(farm.manifest)} title="What the farm says about itself" />
      <Method source={sourceLine(farm.manifest)} lines={methodLines(farm.manifest, costs)} />
    </Rail>
  );
}

const STATE_WORDS: Record<Exclude<FarmData["state"], "ready">, string> = {
  loading: "Reading the farm's latest run…",
  "not-run": "The strategy farm has not run yet, so there is no leaderboard to read. The Lab below still runs one strategy at a time.",
  unavailable: "The farm's data is unavailable right now. Nothing is shown in its place.",
  failed: "The farm's latest run could not be read. Nothing is shown in its place.",
};

function PageReading({ farm, nameOf, costs, onFarm, pick }: { farm: FarmData; nameOf: (k: string) => string; costs: string; onFarm: boolean; pick: (id: string) => void }) {
  if (farm.state !== "ready")
    return (
      <Rail>
        <RailHead id={`product · ${nodeId.product(KINDS.farm)}`} title="Strategy farm" />
        <p className="in-dim">{STATE_WORDS[farm.state]}</p>
        {farm.state !== "loading" && <Lineage id={nodeId.product(KINDS.farm)} what="the strategy farm" />}
      </Rail>
    );
  const t = tally(farm.board, farm.cells);
  const gates = gateCounts(farm.board);
  const best = bestByDsr(farm.board);
  const m = farm.manifest;
  return (
    <Rail>
      <RailHead id={`product · ${nodeId.product(KINDS.farm)} · ${plural(t.cells, "cell", "cells")}`} title="Strategy farm" />
      <Figures
        items={[
          { label: "Cells ran", value: fmtNum(t.ran, 0) },
          { label: "Pass", value: fmtNum(t.pass, 0) },
          { label: "Fail", value: fmtNum(t.fail, 0), tone: t.fail > 0 ? "neg" : undefined },
        ]}
      />
      <Reading
        paras={[
          <>
            The farm runs every literature strategy on each universe that suits it, sweeps its variants and holds the walk-forward pick to the charter's gates. Its latest run{m?.data_asof ? `, on data to ${fmtDate(m.data_asof)},` : ""} tried <b>{plural(t.cells, "cell", "cells")}</b>: {t.ran} ran and {t.skipped} {t.skipped === 1 ? "was" : "were"} skipped.
          </>,
          farm.board.length > 0 && (
            <>
              Of the {farm.board.length} on the leaderboard, <b>{t.pass}</b> passed every gate and <b>{t.fail}</b> failed at least one{t.insufficient > 0 ? `; ${t.insufficient} had too little data for a verdict` : ""}.
            </>
          ),
          gates.length > 0 && <>Gate by gate: {words(gates.map((g) => `${g.passed} of ${g.measured} met ${g.code} (${g.rule})`))}.</>,
          best && (
            <>
              The best cell by deflated Sharpe is <b>{nameOf(best.strategy)} on {universeWords(best.universe)}</b> at {fmtNum(best.dsr_farm, 2)}, {(best.dsr_farm as number) >= CHARTER.dsr ? "at or above" : "below"} the gate of {fmtNum(CHARTER.dsr, 2)}
              {finite(best.oos_sharpe_ann) ? `, with an out-of-sample Sharpe of ${fmtNum(best.oos_sharpe_ann, 2)}` : ""}.
            </>
          ),
        ]}
      />
      {best && <Chips label="Best by deflated Sharpe" items={[{ key: best.cell_id, label: best.cell_id, note: fmtNum(best.dsr_farm, 2), onClick: () => pick(best.cell_id), title: "Select the best cell by deflated Sharpe" }]} />}
      <p className="in-dim">Nothing is selected. Pick a cell, in the figure or in the farm's leaderboard, to light it everywhere and read it here.</p>
      <ToFarm onFarm={onFarm} />
      <Lineage id={nodeId.product(KINDS.farm)} what="the strategy farm" />
      <Caveats notes={caveatsOf(m)} title="What the farm says about itself" />
      <Method source={sourceLine(m)} lines={methodLines(m, costs)} />
    </Rail>
  );
}

export function FarmRail({ picked, farm, nameOf, costs, onFarm, pick }: { picked: FarmPick | null; farm: FarmData; nameOf: (k: string) => string; costs: string; onFarm: boolean; pick: (id: string) => void }) {
  if (picked?.kind === "board") return <BoardReading row={picked.row} cell={picked.cell} farm={farm} nameOf={nameOf} costs={costs} onFarm={onFarm} />;
  if (picked?.kind === "cell") return <SkippedReading cell={picked.cell} farm={farm} nameOf={nameOf} costs={costs} onFarm={onFarm} />;
  return <PageReading farm={farm} nameOf={nameOf} costs={costs} onFarm={onFarm} pick={pick} />;
}
