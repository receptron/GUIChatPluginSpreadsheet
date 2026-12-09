// The cells a Solver request names, found in the workbook: its changing cells and ranges, and its
// constraints read into rows (a cell compared with a number or a cell) and whole-number marks.

import { parseRange } from "./rangeValues";
import { EXCEL_SHEET } from "./errorOrigins";
import { cut } from "./explainText";
import { locateCell, sheetIndex, type NamedCell, type Workbook } from "./workbookCells";
import { fullName, sameCell } from "./whatIfValues";
import { parseConstraint, type ConstraintSide } from "./solver/solveConstraints";
import type { Comparison } from "./solver/solveProblem";

/** One constraint row: a cell compared with a number or another cell. */
export interface ConstraintRow {
  left: NamedCell;
  op: Comparison;
  right: { number: number } | { cell: NamedCell };
}

/** The constraints read: their rows, and for each changing cell whether it must be whole, or 0 or 1. */
export interface LocatedConstraints {
  rows: ConstraintRow[];
  whole: boolean[];
  binary: boolean[];
}

type Rectangle = NonNullable<ReturnType<typeof parseRange>>;

/** A range's cells in reading order, at most `cap` of them; or why there are none. */
function rangeCells(workbook: Workbook, place: Rectangle, written: string, cap: number): NamedCell[] | string {
  const sheet = place.sheetName === null ? 0 : sheetIndex(workbook, place.sheetName);
  const ownSheet = workbook.sheets[sheet]?.name;
  if (sheet < 0 || ownSheet === undefined) return `${cut(written)}: the workbook has no sheet named "${cut(place.sheetName ?? "")}"`;
  if (place.endRow >= EXCEL_SHEET.rows || place.endCol >= EXCEL_SHEET.columns) return `"${cut(written)}" reaches past Excel's last row or column`;
  const [height, width] = [place.endRow - place.startRow + 1, place.endCol - place.startCol + 1];
  if (height * width > cap) return `${cut(written)} holds ${height * width} cells; at most ${cap}`;
  return Array.from({ length: height * width }, (_, index) => ({
    sheet,
    row: place.startRow + Math.floor(index / width),
    col: place.startCol + (index % width),
    ownSheet,
  }));
}

/** The cells a cell or range names, at most `cap` of them; or why there are none. */
function cellsOf(workbook: Workbook, written: string, cap: number): NamedCell[] | string {
  const place = parseRange(written.trim());
  if (!place) return `"${cut(written)}" is not a cell or range such as Inputs!B1:B3`;
  if (place.startRow !== place.endRow || place.startCol !== place.endCol) return rangeCells(workbook, place, written, cap);
  const cell = locateCell(workbook, written);
  return typeof cell === "string" ? cell.replace(/\.$/, "") : [cell];
}

/** Each written cell or range's cells, together, at most `cap`; or the first reason one cannot be read. */
export function allCellsOf(workbook: Workbook, written: string[], cap: number): NamedCell[] | string {
  const found = written.map((each) => cellsOf(workbook, each, cap));
  const problem = found.find((cells) => typeof cells === "string");
  if (typeof problem === "string") return problem;
  const cells = found.flatMap((each) => (typeof each === "string" ? [] : each));
  return cells.length > cap ? `they hold ${cells.length} cells; at most ${cap}` : cells;
}

/** What each left cell is compared with: a number, one cell for all, or a range of the same size, cell by cell. */
function rightSides(workbook: Workbook, right: ConstraintSide, left: NamedCell[], cap: number): ConstraintRow["right"][] | string {
  if ("number" in right) return left.map(() => ({ number: right.number }));
  const cells = cellsOf(workbook, right.reference, cap);
  if (typeof cells === "string") return cells;
  const [only] = cells;
  if (cells.length === 1 && only) return left.map(() => ({ cell: only }));
  return cells.length === left.length ? cells.map((cell) => ({ cell })) : `the right side holds ${cells.length} cells, the left ${left.length}`;
}

/** One constraint's rows, or the cells it marks whole or binary; or why it cannot be read. */
type ReadConstraint = { rows: ConstraintRow[]; whole: NamedCell[]; binary: NamedCell[] } | string;

function readConstraint(workbook: Workbook, text: string, changing: NamedCell[], cap: number): ReadConstraint {
  const parsed = parseConstraint(text);
  if (typeof parsed === "string") return parsed;
  const left = cellsOf(workbook, parsed.left, cap);
  if (typeof left === "string") return left;
  if ("kind" in parsed) {
    const outside = left.find((cell) => !changing.some((each) => sameCell(each, cell)));
    if (outside) return `${fullName(workbook, outside)} is not a changing cell; int and bin apply to changing cells`;
    return { rows: [], whole: parsed.kind === "int" ? left : [], binary: parsed.kind === "bin" ? left : [] };
  }
  const right = rightSides(workbook, parsed.right, left, cap);
  if (typeof right === "string") return right;
  const rows = left.flatMap((cell, index) => {
    const side = right[index];
    return side ? [{ left: cell, op: parsed.op, right: side }] : [];
  });
  return { rows, whole: [], binary: [] };
}

/** The constraints read into rows and the changing cells' marks; or the first that cannot be read, and why. */
export function constraintsOf(workbook: Workbook, written: string[], changing: NamedCell[], cap: number): LocatedConstraints | string {
  const read = written.map((text) => ({ text, constraint: readConstraint(workbook, text, changing, cap) }));
  const problem = read.find(({ constraint }) => typeof constraint === "string");
  if (problem && typeof problem.constraint === "string") return `the constraint "${cut(problem.text)}": ${problem.constraint}`;
  const parts = read.flatMap(({ constraint }) => (typeof constraint === "string" ? [] : [constraint]));
  const rows = parts.flatMap((part) => part.rows);
  if (rows.length > cap) return `the constraints come to ${rows.length} rows; at most ${cap}`;
  const marked = (cells: NamedCell[]): boolean[] => changing.map((cell) => cells.some((each) => sameCell(each, cell)));
  return { rows, whole: marked(parts.flatMap((part) => part.whole)), binary: marked(parts.flatMap((part) => part.binary)) };
}
