// Excel's Group on rows or columns: each one of a span goes one outline level deeper, as `rows` or `columns` entries
// appended to the sheet's (a later entry sets its level over an earlier one's, sheetLayout.ts). Pure.

import { partsAt, type AxisSpan } from "./axisSpans";
import { DEEPEST_OUTLINE_LEVEL } from "./sheetLayout";
import { indexToColumn } from "agentcalc/internal/parser";

export type OutlineAxis = "row" | "column";

interface LevelRun {
  first: number;
  last: number;
  level: number;
}

/** `first` to `last` (0-based) cut where `spans` (sorted, disjoint) start or end, each piece with the level it has now. */
function levelRuns(spans: readonly AxisSpan[], first: number, last: number): LevelRun[] {
  const inside = (index: number): boolean => index > first && index <= last;
  const cuts = [...new Set([first, ...spans.flatMap((span) => [span.first, span.last + 1]).filter(inside), last + 1])].toSorted((a, b) => a - b);
  return cuts.slice(0, -1).map((start, index) => ({ first: start, last: (cuts[index + 1] ?? start + 1) - 1, level: partsAt(spans, start).level ?? 0 }));
}

/** `runs` (each starting where the one before ends) with neighbours at the same level joined. */
function joinedRuns(runs: readonly LevelRun[]): LevelRun[] {
  const starts = runs.filter((run, index) => runs[index - 1]?.level !== run.level);
  const end = runs.at(-1)?.last ?? -1;
  return starts.map(({ first, level }, index) => ({ first, last: (starts[index + 1]?.first ?? end + 1) - 1, level }));
}

const lineName = (axis: OutlineAxis, index: number): string => (axis === "row" ? String(index + 1) : indexToColumn(index));

const spanName = (axis: OutlineAxis, { first, last }: LevelRun): string =>
  first === last ? lineName(axis, first) : `${lineName(axis, first)}:${lineName(axis, last)}`;

/** The entries putting each of `first` to `last` one level deeper than `spans` have it, or why not: one is at the deepest. */
export function groupedEntries(spans: readonly AxisSpan[], first: number, last: number, axis: OutlineAxis): Record<string, unknown>[] | string {
  const runs = joinedRuns(levelRuns(spans, first, last));
  const deepest = runs.find(({ level }) => level >= DEEPEST_OUTLINE_LEVEL);
  if (deepest !== undefined) return `${axis} ${spanName(axis, deepest)} is grouped ${DEEPEST_OUTLINE_LEVEL} levels deep already, the most Excel allows`;
  return runs.map((run) => ({ [axis]: spanName(axis, run), level: run.level + 1 }));
}
