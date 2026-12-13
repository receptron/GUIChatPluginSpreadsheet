// The relationships in a sheet's table, as Excel's Analyze Data and Sheets' Explore suggest them, but
// with their tests: correlations between number columns, each number column's trend over the first
// date column, and number columns whose means differ across a text column's levels. Every p is
// adjusted (Holm) for how many tests the sheet ran, so the list is not a fishing trip.

import { correlation, rSquared, slope } from "agentcalc/internal/functions/analysis-math";
import { correlationCoefficient, correlationProbability } from "agentcalc/internal/functions/correlation-tests-math";
import { fUpper } from "agentcalc/internal/functions/distribution-families-math";
import { oneWayAnovaStatistic } from "agentcalc/internal/functions/hypothesis-tests-math";
import type { NumericPairs } from "agentcalc/internal/functions/numericPairs";
import { adjustedPValues } from "agentcalc/internal/functions/padjust-math";
import { isSpreadsheetErrorValue } from "agentcalc/internal/spreadsheet-errors";
import { classOf, type CellClass } from "./columnProfile";
import { sheetTable, type TableColumn } from "./dataProfile";
import { formulaReaders } from "./dependentCells";
import type { CellArea } from "./errorOrigins";
import { sheetIndex, type Workbook } from "./workbookCells";

/** How many columns of a table are looked at; the rest are counted. */
export const INSIGHT_COLUMNS = 20;
/** The most levels a text column may have to group the rows by. */
const INSIGHT_LEVELS = 10;
/** The fewest rows a test is run on. */
const MIN_ROWS = 3;

export interface Correlation {
  first: number;
  second: number;
  n: number;
  r: number;
  p: number;
  rho: number;
  rhoP: number;
  adjusted: number;
}

export interface Trend {
  col: number;
  n: number;
  slopePerDay: number;
  p: number;
  rSquared: number;
  adjusted: number;
}

interface GroupMean {
  level: string;
  mean: number;
  n: number;
}

export interface GroupDifference {
  by: number;
  col: number;
  n: number;
  f: number;
  p: number;
  means: GroupMean[];
  adjusted: number;
}

export interface SheetInsights {
  sheet: number;
  /** Each column's header, by column index. */
  headers: Map<number, string>;
  dateCol: number | null;
  /** Largest |r| first. */
  correlations: Correlation[];
  /** Smallest adjusted p first. */
  trends: Trend[];
  /** Smallest adjusted p first. */
  groups: GroupDifference[];
  /** How many p values were adjusted together. */
  tests: number;
  /** Number columns holding one value, left out. */
  constant: number[];
  /** Pairs of columns where one's formulas read the other, not tested. */
  derived: [number, number][];
  /** Tests not run: fewer than MIN_ROWS rows in common, or no spread to test. */
  untested: number;
  /** Text columns with a level on every row, as an id, not grouped by. */
  idColumns: number[];
  /** Columns of the table past INSIGHT_COLUMNS. */
  moreColumns: number;
}

/** What a sheet's insights could not be found for, or its insights. */
export type SheetInsightsResult = { sheet: number; missing: "empty" | "no header" } | SheetInsights;

/** The one kind of value a column holds, blanks aside, or null for none or several. */
function kindOf(column: TableColumn): CellClass | null {
  const kinds = new Set(column.cells.map(classOf).filter((kind) => kind !== "blank"));
  return kinds.size === 1 ? ([...kinds][0] ?? null) : null;
}

const numberAt = (column: TableColumn, index: number): number | null => {
  const value = column.cells[index]?.value;
  return typeof value === "number" ? value : null;
};

const textAt = (column: TableColumn, index: number): string | null => {
  const value = column.cells[index]?.value;
  return typeof value === "string" ? value : null;
};

/** The rows where both columns hold a number: `ys` from `y`, `xs` from `x`. */
function pairsOf(y: TableColumn, x: TableColumn): NumericPairs {
  const pairs: NumericPairs = { ys: [], xs: [] };
  y.cells.forEach((_, index) => {
    const [yValue, xValue] = [numberAt(y, index), numberAt(x, index)];
    if (yValue === null || xValue === null) return;
    pairs.ys.push(yValue);
    pairs.xs.push(xValue);
  });
  return pairs;
}

/** Pearson's r and p with Spearman's beside them, or null when there are too few rows or no spread. */
function correlationOf(first: TableColumn, second: TableColumn): Correlation | null {
  const pairs = pairsOf(first, second);
  if (pairs.ys.length < MIN_ROWS) return null;
  const found = [
    correlation(pairs),
    correlationProbability(pairs, "pearson"),
    correlationCoefficient("spearman")(pairs),
    correlationProbability(pairs, "spearman"),
  ];
  const [r, p, rho, rhoP] = found;
  if (typeof r !== "number" || typeof p !== "number" || typeof rho !== "number" || typeof rhoP !== "number") return null;
  return { first: first.col, second: second.col, n: pairs.ys.length, r, p, rho, rhoP, adjusted: p };
}

/** The least-squares slope of `column` per day of `dates`, its p and r², or null when it cannot be fitted. */
function trendOf(column: TableColumn, dates: TableColumn): Trend | null {
  const pairs = pairsOf(column, dates);
  if (pairs.ys.length < MIN_ROWS) return null;
  const [slopePerDay, p, fit] = [slope(pairs), correlationProbability(pairs, "pearson"), rSquared(pairs)];
  if (typeof slopePerDay !== "number" || typeof p !== "number" || typeof fit !== "number") return null;
  return { col: column.col, n: pairs.ys.length, slopePerDay, p, rSquared: fit, adjusted: p };
}

/** Each level's numbers of `column`, in the order the levels first appear; levels with none left out. */
function groupsOf(column: TableColumn, by: TableColumn): Map<string, number[]> {
  const groups = new Map<string, number[]>();
  by.cells.forEach((_, index) => {
    const [level, value] = [textAt(by, index), numberAt(column, index)];
    if (level === null || value === null) return;
    groups.set(level, [...(groups.get(level) ?? []), value]);
  });
  return groups;
}

/** The one-way ANOVA of `column` across the levels of `by`, or null when it cannot be run. */
function groupDifferenceOf(column: TableColumn, by: TableColumn): GroupDifference | null {
  const groups = groupsOf(column, by);
  const values = [...groups.values()];
  const n = values.reduce((sum, group) => sum + group.length, 0);
  if (n < MIN_ROWS) return null;
  const statistic = oneWayAnovaStatistic(values);
  if (isSpreadsheetErrorValue(statistic)) return separatedGroups(groups, n, { by: by.col, col: column.col });
  const p = fUpper(statistic.f, statistic.betweenDegrees, statistic.withinDegrees);
  if (isSpreadsheetErrorValue(p)) return null;
  const means = [...groups.entries()].map(([level, group], index) => ({ level, mean: statistic.means[index] ?? 0, n: group.length }));
  return { by: by.col, col: column.col, n, f: statistic.f, p, means, adjusted: p };
}

/** Levels that each hold one value, not all the same, over more rows than levels: F is infinite and p 0,
 *  as scipy's f_oneway gives it; null otherwise (nothing varies, or a level has one row each). */
function separatedGroups(groups: Map<string, number[]>, n: number, columns: { by: number; col: number }): GroupDifference | null {
  const entries = [...groups.entries()];
  const firsts = entries.map(([, group]) => group[0] ?? 0);
  const constant = entries.every(([, group]) => group.every((value) => value === group[0]));
  if (entries.length < 2 || n <= entries.length || !constant || new Set(firsts).size < 2) return null;
  const means = entries.map(([level, group], index) => ({ level, mean: firsts[index] ?? 0, n: group.length }));
  return { ...columns, n, f: Number.POSITIVE_INFINITY, p: 0, means, adjusted: 0 };
}

/** The table's data area: its rows, and the columns whose reads are followed. */
interface DataArea {
  sheet: number;
  top: number;
  bottom: number;
  columns: readonly number[];
}

/** The data columns an area covers within the data rows, other than `own`. */
const columnsCovered = (data: DataArea, area: CellArea, own: number): number[] =>
  area.top <= data.bottom && data.top <= area.bottom ? data.columns.filter((col) => area.left <= col && col <= area.right && col !== own) : [];

/** The data columns each data column's formulas in the data rows read, directly. */
function columnReads(workbook: Workbook, data: DataArea): Map<number, Set<number>> {
  const reads = new Map(data.columns.map((col) => [col, new Set<number>()]));
  formulaReaders(workbook)
    .formulas.filter((cell) => cell.sheet === data.sheet && data.top <= cell.row && cell.row <= data.bottom)
    .forEach((cell) =>
      cell.areas
        .filter((area) => sheetIndex(workbook, area.sheet) === data.sheet)
        .forEach((area) => columnsCovered(data, area, cell.col).forEach((col) => reads.get(cell.col)?.add(col))),
    );
  return reads;
}

/** Whether `from`'s formulas read `to`, directly or through other columns. */
function reaches(reads: Map<number, Set<number>>, from: number, to: number): boolean {
  const seen = new Set<number>();
  const queue = [from];
  while (queue.length > 0) {
    const col = queue.pop() ?? from;
    if (seen.has(col)) continue;
    seen.add(col);
    const next = [...(reads.get(col) ?? [])];
    if (next.includes(to)) return true;
    queue.push(...next);
  }
  return false;
}

/** The table's columns sorted by what they hold. */
interface Kinds {
  numbers: TableColumn[];
  constant: TableColumn[];
  dates: TableColumn[];
  groupings: TableColumn[];
  ids: TableColumn[];
}

const distinctNumbers = (column: TableColumn): number => new Set(column.cells.flatMap((_, index) => numberAt(column, index) ?? [])).size;

/** A text column's levels and how many rows hold one. */
function levelsOf(column: TableColumn): { levels: number; rows: number } {
  const texts = column.cells.flatMap((_, index) => textAt(column, index) ?? []);
  return { levels: new Set(texts).size, rows: texts.length };
}

function sortedKinds(columns: TableColumn[]): Kinds {
  const kinds: Kinds = { numbers: [], constant: [], dates: [], groupings: [], ids: [] };
  columns.forEach((column) => {
    const kind = kindOf(column);
    if (kind === "number") kinds[distinctNumbers(column) > 1 ? "numbers" : "constant"].push(column);
    if (kind === "date") kinds.dates.push(column);
    if (kind !== "text") return;
    const { levels, rows } = levelsOf(column);
    if (levels >= rows) kinds.ids.push(column);
    else if (levels >= 2 && levels <= INSIGHT_LEVELS) kinds.groupings.push(column);
  });
  return kinds;
}

/** Every pair of the number columns, each once. */
const columnPairs = (numbers: TableColumn[]): [TableColumn, TableColumn][] =>
  numbers.flatMap((first, index) => numbers.slice(index + 1).map((second): [TableColumn, TableColumn] => [first, second]));

/** The tests to run, the pairs left out as derived, and how many could not be run. */
interface Tests {
  correlations: Correlation[];
  trends: Trend[];
  groups: GroupDifference[];
  derived: [number, number][];
  untested: number;
}

/** Runs `test` on each pair not derived, counting the derived and those it could not run. */
function runEach<Pair extends [TableColumn, TableColumn], Found>(
  tests: Tests,
  pairs: Pair[],
  isDerived: (a: number, b: number) => boolean,
  test: (...pair: Pair) => Found | null,
): Found[] {
  return pairs.flatMap((pair) => {
    if (isDerived(pair[0].col, pair[1].col)) {
      tests.derived.push([pair[0].col, pair[1].col]);
      return [];
    }
    const found = test(...pair);
    if (found === null) tests.untested += 1;
    return found === null ? [] : [found];
  });
}

function runTests(kinds: Kinds, isDerived: (a: number, b: number) => boolean): Tests {
  const tests: Tests = { correlations: [], trends: [], groups: [], derived: [], untested: 0 };
  const dates = kinds.dates[0];
  tests.correlations = runEach(tests, columnPairs(kinds.numbers), isDerived, correlationOf);
  tests.trends =
    dates === undefined
      ? []
      : runEach(
          tests,
          kinds.numbers.map((column): [TableColumn, TableColumn] => [column, dates]),
          isDerived,
          trendOf,
        );
  const byGroup = kinds.groupings.flatMap((by) => kinds.numbers.map((column): [TableColumn, TableColumn] => [column, by]));
  tests.groups = runEach(tests, byGroup, isDerived, groupDifferenceOf);
  return tests;
}

/** Holm's adjustment over every p of the sheet, written into each result. */
function adjusted(tests: Tests): number {
  const results: { p: number; adjusted: number }[] = [...tests.correlations, ...tests.trends, ...tests.groups];
  const adjustedPs = adjustedPValues(
    results.map((result) => result.p),
    "holm",
  );
  results.forEach((result, index) => (result.adjusted = adjustedPs[index] ?? result.p));
  return results.length;
}

const byAdjusted = (a: { adjusted: number; p: number }, b: { adjusted: number; p: number }): number => a.adjusted - b.adjusted || a.p - b.p;

/** The columns sorted by kind and the tests run on them, derived pairs left out, p values adjusted. */
function testedColumns(workbook: Workbook, sheet: number, all: TableColumn[]): { kinds: Kinds; tests: Tests; count: number } {
  const kinds = sortedKinds(all.slice(0, INSIGHT_COLUMNS));
  const rows = all[0]?.rows ?? [];
  const reads = columnReads(workbook, { sheet, top: rows[0] ?? 0, bottom: rows.at(-1) ?? -1, columns: all.map((column) => column.col) });
  const tests = runTests(kinds, (a, b) => reaches(reads, a, b) || reaches(reads, b, a));
  return { kinds, tests, count: adjusted(tests) };
}

/** The insights of a table's first INSIGHT_COLUMNS columns, the rest counted. */
function tableInsights(workbook: Workbook, sheet: number, all: TableColumn[]): SheetInsights {
  const columns = all.slice(0, INSIGHT_COLUMNS);
  const { kinds, tests, count } = testedColumns(workbook, sheet, all);
  return {
    sheet,
    headers: new Map(columns.map((column) => [column.col, column.header ?? ""])),
    dateCol: kinds.dates[0]?.col ?? null,
    tests: count,
    correlations: tests.correlations.toSorted((a, b) => Math.abs(b.r) - Math.abs(a.r) || a.adjusted - b.adjusted),
    trends: tests.trends.toSorted(byAdjusted),
    groups: tests.groups.toSorted(byAdjusted),
    constant: kinds.constant.map((column) => column.col),
    derived: tests.derived,
    untested: tests.untested,
    idColumns: kinds.ids.map((column) => column.col),
    moreColumns: all.length - columns.length,
  };
}

/** The insights of one sheet's table. */
export function sheetInsights(workbook: Workbook, sheet: number): SheetInsightsResult {
  const table = sheetTable(workbook, sheet);
  if (table === null) return { sheet, missing: "empty" };
  return table.hasHeader ? tableInsights(workbook, sheet, table.columns) : { sheet, missing: "no header" };
}
