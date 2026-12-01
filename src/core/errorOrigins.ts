// Where each erroring formula cell's error starts: one bad cell can make a whole column and the
// summary reading it error too, and an agent fixing the workbook needs the one, not the rest.

import { columnToIndex } from "../engine/parser";
import { UNQUOTED_SHEET_NAME } from "../engine/sheetReference";
import { boundWholeReferences } from "../engine/wholeReferences";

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
}

/** A cell an error starts from, and how many other erroring cells take their error from it. */
export interface ErrorOrigin {
  cell: ErrorCell;
  dependents: number;
}

// A whole column or row is bounded to Excel's sheet size: the cells past any data are not errors.
const EXCEL_SHEET = { rows: 1_048_576, columns: 16_384 };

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

/** The cells and ranges a formula's text names, string literals left out. */
export function referencedAreas(formula: string, ownSheet: string): CellArea[] {
  const bounded = boundWholeReferences(formula, () => EXCEL_SHEET);
  const parts = bounded.split(/("(?:[^"]|"")*(?:"|$))/);
  return parts.flatMap((part, index) => (index % 2 === 1 ? [] : [...part.matchAll(REFERENCE)].map((match) => areaOf(match, ownSheet))));
}

const inside = (area: CellArea, cell: ErrorCell): boolean =>
  area.sheet === cell.sheet && cell.row >= area.top && cell.row <= area.bottom && cell.col >= area.left && cell.col <= area.right;

const placeKey = (row: number, col: number): string => `${row},${col}`;

/** The erroring cells of one sheet: in the order given, and by place. */
interface SheetCells {
  inOrder: ErrorCell[];
  byPlace: Map<string, ErrorCell>;
}

function cellsBySheet(cells: ErrorCell[]): Map<string, SheetCells> {
  const bySheet = new Map<string, SheetCells>();
  cells.forEach((cell) => {
    const sheetCells = bySheet.get(cell.sheet) ?? { inOrder: [], byPlace: new Map<string, ErrorCell>() };
    sheetCells.inOrder.push(cell);
    sheetCells.byPlace.set(placeKey(cell.row, cell.col), cell);
    bySheet.set(cell.sheet, sheetCells);
  });
  return bySheet;
}

/** The erroring cells inside an area: looked up place by place when the area is the smaller,
 *  so a chain of `=A1+1` cells costs one lookup a step, not a pass over the sheet. */
function cellsInside(area: CellArea, sheetCells: SheetCells | undefined): ErrorCell[] {
  if (!sheetCells) return [];
  const [height, width] = [area.bottom - area.top + 1, area.right - area.left + 1];
  if (height * width > sheetCells.inOrder.length) return sheetCells.inOrder.filter((cell) => inside(area, cell));
  return Array.from({ length: height }, (_, row) =>
    Array.from({ length: width }, (_, col) => sheetCells.byPlace.get(placeKey(area.top + row, area.left + col))),
  )
    .flat()
    .filter((cell): cell is ErrorCell => cell !== undefined);
}

/** Each cell's next steps toward its origin: the erroring cells it names that hold its error, in the
 *  order it names them, as an operator answers its left operand's error first (`=B1+A1` is B1's). */
function nextSteps(cells: ErrorCell[]): Map<ErrorCell, ErrorCell[]> {
  const bySheet = cellsBySheet(cells);
  return new Map(
    cells.map((cell) => {
      const named = referencedAreas(cell.formula, cell.sheet).flatMap((area) => cellsInside(area, bySheet.get(area.sheet)));
      return [cell, [...new Set(named)].filter((other) => other !== cell && other.code === cell.code)];
    }),
  );
}

/** Walks from `start` to the cell its error starts from, remembering the answer for every cell passed. */
function walkToOrigin(start: ErrorCell, steps: Map<ErrorCell, ErrorCell[]>, originOf: Map<ErrorCell, ErrorCell>): void {
  const path = new Set<ErrorCell>();
  let current = start;
  let origin = originOf.get(current);
  while (origin === undefined) {
    path.add(current);
    // A step already on the walk is a cycle: the walk stops where it would close.
    const next = (steps.get(current) ?? []).find((step) => !path.has(step));
    if (next === undefined) origin = current;
    else [current, origin] = [next, originOf.get(next)];
  }
  path.forEach((cell) => originOf.set(cell, origin));
}

/**
 * The cells errors start from, the one most other cells take their error from first, then in the
 * order given. A cell's error is followed into a cell it names only when that cell holds the same
 * error: where the code changes, the error starts there.
 */
export function errorOrigins(cells: ErrorCell[]): ErrorOrigin[] {
  const steps = nextSteps(cells);
  const originOf = new Map<ErrorCell, ErrorCell>();
  cells.forEach((cell) => walkToOrigin(cell, steps, originOf));
  const counts = new Map<ErrorCell, number>();
  cells.forEach((cell) => {
    const origin = originOf.get(cell) ?? cell;
    counts.set(origin, (counts.get(origin) ?? 0) + 1);
  });
  // Origins first in the order given, so cells that cause as many keep that order.
  return cells.flatMap((cell) => (counts.has(cell) ? [{ cell, dependents: (counts.get(cell) ?? 1) - 1 }] : [])).sort((a, b) => b.dependents - a.dependents);
}
