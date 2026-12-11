// Typed total and subtotal rows inside a table's data: a row whose numbers each are the sum of their
// column over the rows above it, so a SUM or GROUPBY over the column counts the data twice. Pure.

import { indexToColumn } from "../engine/parser";
import { valueText } from "./explainText";
import { ERROR_SAMPLES } from "./calculationErrors";
import { listedFew } from "./listedFew";
import type { ProfiledCell } from "./columnProfile";

/** A table's data: each data row's sheet row (from 0), and each column's cell in each of those rows. */
export interface TotalRowsTable {
  rows: readonly number[];
  columns: readonly { col: number; cells: readonly ProfiledCell[] }[];
}

/** A total row found: its sheet row, its first text, the sheet rows it sums and the columns it sums them in. */
export interface TotalRow {
  row: number;
  label: string | null;
  /** The data rows summed, as sheet rows from 0. */
  summed: number[];
  /** Whether total rows lie among the rows summed and were left out of the sum (a grand total over subtotals). */
  overTotals: boolean;
  cols: number[];
}

// As numpy's isclose with rtol 1e-9 and atol 0: a typed total equals the sum up to floating rounding.
const RELATIVE_TOLERANCE = 1e-9;
// A sum over one number is that number: a total needs at least two.
const FEWEST_TERMS = 2;
// The word ends at a letter or digit of any script, as Python's Unicode \b does, so "Totalé" is no label.
const TOTAL_LABEL = /^(?:grand\s+|sub-?\s?)?totals?(?![\p{L}\p{N}_])|^sum(?![\p{L}\p{N}_])|^(?:合計|小計|総計|総合計)/iu;

const cellAt = (table: TotalRowsTable, column: number, index: number): ProfiledCell | undefined => table.columns[column]?.cells[index];

/** The number a cell adds to a sum: a number that is not a date, or null. */
function addend(cell: ProfiledCell | undefined): number | null {
  if (cell === undefined || cell.blank || cell.date) return null;
  // A calculated number is finite (the engine turns the rest into errors); anything else adds nothing, as nansum skips NaN.
  return typeof cell.value === "number" && Number.isFinite(cell.value) ? cell.value : null;
}

// A sum past the largest double is Infinity, which np.isclose sets apart from every finite value.
const isClose = (value: number, sum: number): boolean => Number.isFinite(sum) && Math.abs(value - sum) <= RELATIVE_TOLERANCE * Math.abs(sum);

/** The columns (indices into table.columns) where row `index` holds a number that is not a date. */
const numberColumns = (table: TotalRowsTable, index: number): number[] =>
  table.columns.flatMap((_, column) => (addend(cellAt(table, column, index)) === null ? [] : [column]));

/** Whether the number of `column` at `index` is the sum of its column over `segment`, of two numbers or more. */
function sumsColumn(table: TotalRowsTable, column: number, index: number, segment: readonly number[]): boolean {
  const terms = segment.flatMap((each) => addend(cellAt(table, column, each)) ?? []);
  const value = addend(cellAt(table, column, index));
  return (
    value !== null &&
    terms.length >= FEWEST_TERMS &&
    isClose(
      value,
      terms.reduce((sum, term) => sum + term, 0),
    )
  );
}

/** The text of a row's cells that are text, in column order. */
const rowTexts = (table: TotalRowsTable, index: number): string[] =>
  table.columns.flatMap((_, column) => {
    const value = cellAt(table, column, index)?.value;
    return typeof value === "string" && value.trim() !== "" ? [value] : [];
  });

const isBlankOrText = (cell: ProfiledCell | undefined): boolean => cell === undefined || cell.blank || typeof cell.value === "string";
const holdsNumber = (cell: ProfiledCell | undefined): boolean => cell !== undefined && !cell.blank && typeof cell.value === "number";

/** A column left of every column summed that the row leaves blank or text while every row of the segment holds a number
 *  (a date included) there: the key a total has no value for. Keys sit left of what they key, so an amount missing right
 *  of an id is not one. */
const leavesKeyOut = (table: TotalRowsTable, index: number, segment: readonly number[], summed: readonly number[]): boolean =>
  table.columns.some(
    (_, column) =>
      column < Math.min(...summed) && isBlankOrText(cellAt(table, column, index)) && segment.every((each) => holdsNumber(cellAt(table, column, each))),
  );

/** Whether more than the arithmetic says row `index` is a total: a label, two columns summed, or its key left out. */
const looksLikeTotal = (table: TotalRowsTable, index: number, segment: readonly number[], columns: readonly number[]): boolean =>
  columns.length >= FEWEST_TERMS || rowTexts(table, index).some((text) => TOTAL_LABEL.test(text.trim())) || leavesKeyOut(table, index, segment, columns);

/** The columns row `index` sums over `segment`, or null when it is not a total of it. */
function summedColumns(table: TotalRowsTable, index: number, segment: readonly number[]): number[] | null {
  const columns = numberColumns(table, index);
  if (columns.length === 0 || !columns.every((column) => sumsColumn(table, column, index, segment))) return null;
  if (columns.every((column) => addend(cellAt(table, column, index)) === 0)) return null;
  return looksLikeTotal(table, index, segment, columns) ? columns : null;
}

const hasFormula = (table: TotalRowsTable, index: number): boolean => table.columns.some((_, column) => cellAt(table, column, index)?.formula === true);

const indicesFrom = (start: number, end: number): number[] => Array.from({ length: Math.max(0, end - start) }, (_, offset) => start + offset);

/** Row `index` as a total row over the rows since the last total, or over every data row above that is not a total. */
function totalAt(table: TotalRowsTable, index: number, found: readonly number[]): Omit<TotalRow, "row" | "label"> | null {
  if (hasFormula(table, index)) return null;
  const sinceLast = indicesFrom((found.at(-1) ?? -1) + 1, index);
  const sub = summedColumns(table, index, sinceLast);
  if (sub !== null) return { summed: sinceLast, overTotals: false, cols: sub };
  if (found.length === 0) return null;
  const allAbove = indicesFrom(0, index).filter((each) => !found.includes(each));
  const grand = summedColumns(table, index, allAbove);
  const skipsTotals = found.some((each) => each > (allAbove[0] ?? index) && each < (allAbove.at(-1) ?? -1));
  return grand === null ? null : { summed: allAbove, overTotals: skipsTotals, cols: grand };
}

/** The total rows inside a table's data, top to bottom. */
export function totalRows(table: TotalRowsTable): TotalRow[] {
  const found: number[] = [];
  return table.rows.flatMap((row, index) => {
    const total = totalAt(table, index, found);
    if (total === null) return [];
    found.push(index);
    const sheetRow = (each: number): number => table.rows[each] ?? 0;
    const cols = total.cols.map((column) => table.columns[column]?.col ?? 0);
    return [{ row, label: rowTexts(table, index)[0] ?? null, summed: total.summed.map(sheetRow), overTotals: total.overTotals, cols }];
  });
}

const columnsText = (cols: readonly number[]): string => {
  const letters = cols.map(indexToColumn);
  return letters.length === 1 ? `column ${letters[0]}` : `columns ${letters.slice(0, -1).join(", ")} and ${letters.at(-1) ?? ""}`;
};

/** `row 8 ("Total") is the sum of rows 2 to 7 in column C`. */
function totalRowText({ row, label, summed, overTotals, cols }: TotalRow): string {
  const named = label === null ? `row ${row + 1}` : `row ${row + 1} (${valueText(label)})`;
  const span = `rows ${(summed[0] ?? 0) + 1} to ${(summed.at(-1) ?? 0) + 1}`;
  return `${named} is the sum of ${span}${overTotals ? " less the total rows among them" : ""} in ${columnsText(cols)}`;
}

/** The profile's problem line for a table's total rows, or none. */
export function totalRowsProblem(totals: readonly TotalRow[]): string[] {
  if (totals.length === 0) return [];
  return [`total rows inside the data (a SUM or GROUPBY over the column counts them twice): ${listedFew(totals.map(totalRowText), "; ", ERROR_SAMPLES)}`];
}
