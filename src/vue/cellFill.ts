// Fill down and fill right, as Excel's Ctrl+D and Ctrl+R: the first cell of each line of the selection
// is copied into the rest of the line, a formula's relative references moved by the distance. Rows a
// filter hides are skipped, as Excel fills only the cells it shows. Pure.

import type { StorableCell } from "../core/types";
import { copiedCell, type CellWrite } from "./cellBlocks";
import type { CellRange } from "./selection";
import type { CellCoord } from "./sheetHeadings";

export type FillDirection = "down" | "right";

const spanOf = (first: number, last: number): number[] => Array.from({ length: last - first + 1 }, (_, offset) => first + offset);

/** The lines a fill runs along, each in order: every column's shown rows going down, or every shown row's columns going right. */
export function fillLines(range: CellRange, direction: FillDirection, hidden: ReadonlySet<number> = new Set()): CellCoord[][] {
  const rows = spanOf(range.top, range.bottom).filter((row) => !hidden.has(row));
  const columns = spanOf(range.left, range.right);
  if (direction === "down") return columns.map((col) => rows.map((row) => ({ row, col })));
  return rows.map((row) => columns.map((col) => ({ row, col })));
}

/** The range a fill covers: the selection, or with one cell chosen, that cell and the one above (left of) it; null at the sheet's edge. */
export function fillRange(selection: CellRange | null, cell: CellCoord, direction: FillDirection): CellRange | null {
  if (selection) return selection;
  const before = direction === "down" ? { row: cell.row - 1, col: cell.col } : { row: cell.row, col: cell.col - 1 };
  if (before.row < 0 || before.col < 0) return null;
  return { top: before.row, left: before.col, bottom: cell.row, right: cell.col };
}

/** The writes copying each line's first cell into the rest of it. */
export function copyFillWrites(data: readonly (readonly StorableCell[])[], lines: readonly (readonly CellCoord[])[]): CellWrite[] {
  return lines.flatMap(([source, ...targets]) => {
    if (!source) return [];
    const cell = data[source.row]?.[source.col];
    return targets.map(({ row, col }) => ({ row, col, cell: copiedCell(cell, { rows: row - source.row, columns: col - source.col }) }));
  });
}
