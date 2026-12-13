// Which cells of an opened sheet are unlocked, as Excel decides a cell's format: a written cell's own, else its
// row's when the row is formatted, else its column's. Written as A1 ranges over the loaded grid. Pure.

import { blockText } from "agentcalc/internal/dataTables";
import { indexToColumn } from "agentcalc/internal/parser";
import { unmetered, type WorkMeter } from "agentcalc/internal/workMeter";

/** Columns `[first, last]`, 0-based and inclusive. */
export type Run = readonly [number, number];

/** A part of a row whose cells all take one format: a written cell, or a column span. */
export interface Span {
  run: Run;
  unlocked: boolean;
}

export interface CellLocks {
  /** Each written cell's place and whether its own format is unlocked. */
  cells: readonly { row: number; col: number; unlocked: boolean }[];
  /** Formatted rows, by row: whether their format is unlocked. */
  rows: ReadonlyMap<number, boolean>;
  /** Columns whose cells, unwritten and in a row without a format, are unlocked. */
  columns: readonly Run[];
  /** The loaded grid; nothing past it is listed. */
  height: number;
  width: number;
  /** The rows the sheet's data has, against which a whole column (`B:B`) is read. */
  dataRows: number;
}

/** The most unlocked ranges a sheet takes from a workbook; the rest stay locked. */
export const MAX_IMPORTED_UNLOCKED_RANGES = 1_000;

/** `runs` sorted, overlapping or touching ones joined. */
function joined(runs: readonly Run[]): Run[] {
  const sorted = [...runs].toSorted((a, b) => a[0] - b[0]);
  return sorted.reduce<Run[]>((all, run) => {
    const last = all.at(-1);
    if (last !== undefined && run[0] <= last[1] + 1) all[all.length - 1] = [last[0], Math.max(last[1], run[1])];
    else all.push(run);
    return all;
  }, []);
}

/** The index of the first of `runs` that `isPast` holds for; it must hold for every run after one it holds for. */
function firstWhere(runs: readonly Run[], isPast: (run: Run) => boolean): number {
  const search = (low: number, high: number): number => {
    if (low >= high) return low;
    const middle = Math.floor((low + high) / 2);
    const run = runs[middle];
    return run !== undefined && isPast(run) ? search(low, middle) : search(middle + 1, high);
  };
  return search(0, runs.length);
}

/** The parts of sorted, disjoint `runs` within columns `first` to `last`. */
export function between(runs: readonly Run[], first: number, last: number): Run[] {
  if (first > last) return [];
  const inside = runs.slice(
    firstWhere(runs, (run) => run[1] >= first),
    firstWhere(runs, (run) => run[0] > last),
  );
  return inside.map((run): Run => [Math.max(run[0], first), Math.min(run[1], last)]);
}

/** The first column from `column` on that no span has set yet, shortening the path walked for later calls; `meter`
 *  is told each column the walk visits. */
function unsetFrom(nextUnset: number[], column: number, meter: WorkMeter): number {
  const walked: number[] = [];
  let current = column;
  while ((nextUnset[current] ?? current) !== current) {
    walked.push(current);
    current = nextUnset[current] ?? current;
  }
  meter(walked.length + 1);
  walked.forEach((visited) => (nextUnset[visited] = current));
  return current;
}

/** Consecutive columns set alike, as sorted spans; columns left unset are in none. */
function spansOf(setting: readonly (boolean | undefined)[]): Span[] {
  return setting.reduce<Span[]>((spans, unlocked, column) => {
    const last = spans.at(-1);
    if (unlocked === undefined) return spans;
    if (last !== undefined && last.run[1] === column - 1 && last.unlocked === unlocked) last.run = [last.run[0], column];
    else spans.push({ run: [column, column], unlocked });
    return spans;
  }, []);
}

/** `spans` that may overlap as disjoint ones within `width` columns, sorted: where they overlap, the later one
 *  sets the columns. Latest first, each column is set once, skipping set ones through `unsetFrom`; `meter` is told
 *  the columns each walk visits. */
export function lastWins(spans: readonly Span[], width: number, meter: WorkMeter = unmetered): Span[] {
  const setting = Array.from({ length: width }, (): boolean | undefined => undefined);
  const nextUnset = Array.from({ length: width + 1 }, (_, column) => column);
  spans.toReversed().forEach(({ run, unlocked }) => {
    const last = Math.min(run[1], width - 1);
    let column = run[0] < width ? unsetFrom(nextUnset, run[0], meter) : width;
    while (column <= last) {
      setting[column] = unlocked;
      nextUnset[column] = column + 1;
      column = unsetFrom(nextUnset, column + 1, meter);
    }
  });
  return spansOf(setting);
}

/** `base` with each of `spans` (disjoint) setting its columns, within `width` columns. */
export function overlaid(base: readonly Run[], spans: readonly Span[], width: number): Run[] {
  const sorted = spans.filter((span) => span.run[0] < width).toSorted((a, b) => a.run[0] - b.run[0]);
  const { pieces, next } = sorted.reduce<{ pieces: Run[]; next: number }>(
    (walk, { run, unlocked }) => {
      const end = Math.min(run[1], width - 1);
      walk.pieces.push(...between(base, walk.next, run[0] - 1));
      if (unlocked) walk.pieces.push([run[0], end]);
      return { pieces: walk.pieces, next: Math.max(walk.next, end + 1) };
    },
    { pieces: [], next: 0 },
  );
  return joined([...pieces, ...between(base, next, width - 1)]);
}

/** Rows alike from `top` to `bottom`, and the columns unlocked in each. */
interface Band {
  top: number;
  bottom: number;
  runs: Run[];
}

/** Each row's written cells as spans, a cell written twice taking its last format. */
function cellsByRow(locks: CellLocks): Map<number, Span[]> {
  const byRow = new Map<number, Map<number, boolean>>();
  locks.cells.forEach(({ row, col, unlocked }) => byRow.set(row, (byRow.get(row) ?? new Map<number, boolean>()).set(col, unlocked)));
  return new Map([...byRow].map(([row, cols]) => [row, [...cols].map(([col, unlocked]): Span => ({ run: [col, col], unlocked }))]));
}

/** A row's unlocked columns: its own format's, else the columns', with its written cells' own. */
function rowRuns(locks: CellLocks, columns: readonly Run[], row: number, cells: readonly Span[]): Run[] {
  const format = locks.rows.get(row);
  const base: readonly Run[] = format === undefined ? columns : format ? [[0, locks.width - 1]] : [];
  return overlaid(base, cells, locks.width);
}

const sameRuns = (a: readonly Run[], b: readonly Run[]): boolean =>
  a.length === b.length && a.every((run, index) => run[0] === b[index]?.[0] && run[1] === b[index]?.[1]);

/** `bands` with neighbours unlocking the same columns joined. */
const joinedBands = (bands: readonly Band[]): Band[] =>
  bands.reduce<Band[]>((all, band) => {
    const last = all.at(-1);
    if (last !== undefined && last.bottom + 1 === band.top && sameRuns(last.runs, band.runs)) all[all.length - 1] = { ...last, bottom: band.bottom };
    else all.push(band);
    return all;
  }, []);

/** The loaded grid as bands: each row holding a written cell or a format alone, the rows between them together. */
function bandsOf(locks: CellLocks): Band[] {
  const columns = between(joined(locks.columns), 0, locks.width - 1);
  const byRow = cellsByRow(locks);
  const special = [...new Set([...byRow.keys(), ...locks.rows.keys()])].filter((row) => row >= 0 && row < locks.height).toSorted((a, b) => a - b);
  const { bands, next } = special.reduce<{ bands: Band[]; next: number }>(
    (walk, row) => {
      if (row > walk.next) walk.bands.push({ top: walk.next, bottom: row - 1, runs: columns });
      walk.bands.push({ top: row, bottom: row, runs: rowRuns(locks, columns, row, byRow.get(row) ?? []) });
      return { bands: walk.bands, next: row + 1 };
    },
    { bands: [], next: 0 },
  );
  if (next < locks.height) bands.push({ top: next, bottom: locks.height - 1, runs: columns });
  return joinedBands(bands);
}

/** One band's run as a range: whole columns when it spans every row the sheet's data has. */
function rangeText(locks: CellLocks, band: Band, run: Run): string {
  const wholeColumns = band.top === 0 && band.bottom === locks.height - 1 && locks.height === locks.dataRows;
  return wholeColumns ? `${indexToColumn(run[0])}:${indexToColumn(run[1])}` : blockText({ top: band.top, left: run[0], bottom: band.bottom, right: run[1] });
}

/** The unlocked cells of the loaded grid as ranges, at most `MAX_IMPORTED_UNLOCKED_RANGES`; `cut` when there were more. */
export function unlockedRanges(locks: CellLocks): { ranges: string[]; cut: boolean } {
  if (locks.height <= 0 || locks.width <= 0) return { ranges: [], cut: false };
  const ranges: string[] = [];
  // Stops at the first range past the cap, so a sheet of many ranges writes no more text than it keeps.
  const cut = bandsOf(locks).some((band) => band.runs.some((run) => ranges.push(rangeText(locks, band, run)) > MAX_IMPORTED_UNLOCKED_RANGES));
  return { ranges: ranges.slice(0, MAX_IMPORTED_UNLOCKED_RANGES), cut };
}
