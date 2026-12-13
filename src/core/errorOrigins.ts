// Where each erroring formula cell's error starts: one bad cell can make a whole column and the
// summary reading it error too, and an agent fixing the workbook needs the one, not the rest.

import { EXCEL_COLUMNS, EXCEL_ROWS } from "agentcalc/internal/excelGrid";
import { columnToIndex } from "agentcalc/internal/parser";
import { UNQUOTED_SHEET_NAME } from "agentcalc/internal/sheetReference";
import { sheetNameMatching } from "agentcalc/internal/sheetNames";
import { boundWholeReferences } from "agentcalc/internal/wholeReferences";
import { withSheetNamedOnceAtEnds } from "agentcalc/internal/sheetRangeEnds";
import { withSheetSpansWritten } from "agentcalc/internal/threeDReferences";

/** A rectangle of one sheet, rows and columns 0-based and inclusive. */
export interface CellArea {
  sheet: string;
  top: number;
  left: number;
  bottom: number;
  right: number;
}

/** A formula cell whose calculated value is an error. */
export interface ErrorCell {
  sheet: string;
  row: number;
  col: number;
  code: string;
  formula: string;
  /** The formula with the defined names it uses written in, read for its references; `formula` when absent. */
  reads?: string;
}

/** A cell an error starts from, and how many other erroring cells take their error from it. */
export interface ErrorOrigin {
  cell: ErrorCell;
  dependents: number;
}

// A whole column or row is bounded to Excel's sheet size: the cells past any data are not errors.
export const EXCEL_SHEET = { rows: EXCEL_ROWS, columns: EXCEL_COLUMNS };

const SHEET_PREFIX = String.raw`(?:'((?:[^']|'')+)'|(${UNQUOTED_SHEET_NAME}))!`;
// Either case, as the engine reads `=SUM(a1:b2)`.
const CELL = String.raw`\$?([A-Za-z]{1,3})\$?([1-9]\d*)`;
// Not inside a longer name or number (`LOG10(`, `1E3`, `ABCD1`, a `A1.x` name), nor the cell part of a sheet-qualified one.
const REFERENCE = new RegExp(String.raw`(?<![\p{L}\p{N}_.$'!])(?:${SHEET_PREFIX})?${CELL}(?::${CELL})?(?![\p{L}\p{N}_.(!])`, "gu");

/** The area one matched reference names. */
function areaOf(match: RegExpMatchArray, ownSheet: string): CellArea {
  const [, quotedSheet, plainSheet, firstColumn = "A", firstRow = "1", lastColumn = firstColumn, lastRow = firstRow] = match;
  const [rowA, rowB] = [Number(firstRow) - 1, Number(lastRow) - 1];
  const [colA, colB] = [columnToIndex(firstColumn.toUpperCase()), columnToIndex(lastColumn.toUpperCase())];
  const sheet = quotedSheet?.replace(/''/g, "'") ?? plainSheet ?? ownSheet;
  return { sheet, top: Math.min(rowA, rowB), bottom: Math.max(rowA, rowB), left: Math.min(colA, colB), right: Math.max(colA, colB) };
}

/** The cells and ranges a formula's text names, string literals left out; a reference across several of
 *  `sheetNames` (the workbook's tabs, in order) names its area on each of them. */
export function referencedAreas(formula: string, ownSheet: string, sheetNames: readonly string[] = [ownSheet]): CellArea[] {
  const bounded = boundWholeReferences(withSheetSpansWritten(withSheetNamedOnceAtEnds(formula), sheetNames), () => EXCEL_SHEET);
  const parts = bounded.split(/("(?:[^"]|"")*(?:"|$))/);
  return parts.flatMap((part, index) => (index % 2 === 1 ? [] : [...part.matchAll(REFERENCE)].map((match) => areaOf(match, ownSheet))));
}

/** The erroring cells of one sheet holding one code, column by column, each column's ordered by row. */
interface CodeColumns {
  columns: number[];
  byColumn: Map<number, ErrorCell[]>;
}

const indexKey = (sheet: string, code: string): string => JSON.stringify([sheet, code]);

/** The given cells, indexed by sheet and code: a lookup reaches only cells that could be a step. */
interface ErrorIndex {
  byKey: Map<string, CodeColumns>;
  /** The sheets the cells are on, so a name written in another case finds its sheet. */
  sheets: string[];
  /** The workbook's sheets in tab order, which a reference across several sheets spans. */
  workbookSheets: readonly string[];
}

function indexCells(cells: ErrorCell[], workbookSheets: readonly string[]): ErrorIndex {
  return { byKey: indexByKey(cells), sheets: [...new Set(cells.map((cell) => cell.sheet))], workbookSheets };
}

function indexByKey(cells: ErrorCell[]): Map<string, CodeColumns> {
  const index = new Map<string, CodeColumns>();
  cells.forEach((cell) => {
    const key = indexKey(cell.sheet, cell.code);
    const entry = index.get(key) ?? { columns: [], byColumn: new Map<number, ErrorCell[]>() };
    const column = entry.byColumn.get(cell.col) ?? [];
    column.push(cell);
    entry.byColumn.set(cell.col, column);
    index.set(key, entry);
  });
  index.forEach((entry) => {
    entry.columns = [...entry.byColumn.keys()].toSorted((a, b) => a - b);
    entry.byColumn.forEach((column, col) =>
      entry.byColumn.set(
        col,
        column.toSorted((a, b) => a.row - b.row),
      ),
    );
  });
  return index;
}

/** The first position in an ascending list whose value is at least `least`. */
function firstAtLeast<T>(list: T[], least: number, valueOf: (item: T) => number): number {
  const search = (low: number, high: number): number => {
    if (low >= high) return low;
    const middle = Math.floor((low + high) / 2);
    const item = list[middle];
    return item !== undefined && valueOf(item) < least ? search(middle + 1, high) : search(low, middle);
  };
  return search(0, list.length);
}

/** The first cell of an ordered column within the area's rows that `accepts` takes. A loop, not a
 *  slice, so a lookup that ends early costs no more than the rows it read. */
function firstInColumn(column: ErrorCell[], area: CellArea, accepts: (cell: ErrorCell) => boolean): ErrorCell | undefined {
  for (let position = firstAtLeast(column, area.top, (cell) => cell.row); position < column.length; position += 1) {
    const cell = column[position];
    if (cell === undefined || cell.row > area.bottom) return undefined;
    if (accepts(cell)) return cell;
  }
  return undefined;
}

const readsEarlier = (a: ErrorCell, b: ErrorCell | undefined): boolean => b === undefined || a.row < b.row || (a.row === b.row && a.col < b.col);

/** The first cell inside an area, in the engine's reading order (along each row, then down), that
 *  `accepts` takes. Only the columns holding such cells are visited, each from the area's first row,
 *  so a whole column costs no more than its errors. */
function firstInside(area: CellArea, entry: CodeColumns | undefined, accepts: (cell: ErrorCell) => boolean): ErrorCell | undefined {
  if (!entry) return undefined;
  const firstColumn = firstAtLeast(entry.columns, area.left, (col) => col);
  const columns = entry.columns.slice(firstColumn).filter((col) => col <= area.right);
  return columns.reduce<ErrorCell | undefined>((earliest, col) => {
    const found = firstInColumn(entry.byColumn.get(col) ?? [], area, accepts);
    return found && readsEarlier(found, earliest) ? found : earliest;
  }, undefined);
}

/** A cell's next step toward its origin: the first erroring cell it names that holds its error and
 *  is not already on the walk, in the order it names them, as an operator answers its left operand's
 *  error first (`=B1+A1` is B1's). */
function nextStep(cell: ErrorCell, index: ErrorIndex, path: Set<ErrorCell>): ErrorCell | undefined {
  const accepts = (other: ErrorCell): boolean => other !== cell && !path.has(other);
  const entryFor = (area: CellArea): CodeColumns | undefined => {
    const sheet = sheetNameMatching(index.sheets, area.sheet);
    return sheet === null ? undefined : index.byKey.get(indexKey(sheet, cell.code));
  };
  return referencedAreas(cell.reads ?? cell.formula, cell.sheet, index.workbookSheets).reduce<ErrorCell | undefined>(
    (found, area) => found ?? firstInside(area, entryFor(area), accepts),
    undefined,
  );
}

/** Walks from `start` to the cell its error starts from, remembering the answer for every cell passed.
 *  A step already on the walk would close a cycle, so it is never taken. */
function walkToOrigin(start: ErrorCell, index: ErrorIndex, originOf: Map<ErrorCell, ErrorCell>): void {
  const path = new Set<ErrorCell>();
  let current = start;
  let origin = originOf.get(current);
  while (origin === undefined) {
    path.add(current);
    const next = nextStep(current, index, path);
    if (next === undefined) origin = current;
    else [current, origin] = [next, originOf.get(next)];
  }
  path.forEach((cell) => originOf.set(cell, origin));
}

/** Each of `cells` mapped to the cell its error starts from: itself when it names no cell holding its error. */
export function errorOriginOf(cells: ErrorCell[], workbookSheets: readonly string[] = []): Map<ErrorCell, ErrorCell> {
  const index = indexCells(cells, workbookSheets);
  const originOf = new Map<ErrorCell, ErrorCell>();
  cells.forEach((cell) => walkToOrigin(cell, index, originOf));
  return originOf;
}

/**
 * The cells errors start from, the one most other cells take their error from first, then in the
 * order given. A cell's error is followed into a cell it names only when that cell holds the same
 * error: where the code changes, the error starts there.
 */
export function errorOrigins(cells: ErrorCell[], workbookSheets: readonly string[] = []): ErrorOrigin[] {
  const originOf = errorOriginOf(cells, workbookSheets);
  const counts = new Map<ErrorCell, number>();
  cells.forEach((cell) => {
    const origin = originOf.get(cell) ?? cell;
    counts.set(origin, (counts.get(origin) ?? 0) + 1);
  });
  // Origins first in the order given, so cells that cause as many keep that order.
  return cells.flatMap((cell) => (counts.has(cell) ? [{ cell, dependents: (counts.get(cell) ?? 1) - 1 }] : [])).toSorted((a, b) => b.dependents - a.dependents);
}
