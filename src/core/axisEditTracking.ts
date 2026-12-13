// Where the cells an edit call has written or cleared go when rows or columns of their sheet are inserted or
// deleted, by the rule references move by (axisShift.ts), so a later edit of the call is checked against where
// they are now; and how many formulas a change rewrote. Rows and columns are 0-based here. Pure.

import { shiftedSpan, type AxisChange } from "agentcalc/internal/axisShift";
import { EXCEL_COLUMNS, EXCEL_ROWS } from "agentcalc/internal/excelGrid";
import type { SheetAxisChange } from "agentcalc/internal/referenceShift";
import { formulaIn } from "./workbookCells";
import type { SpreadsheetSheet } from "./types";

export interface GridPlace {
  row: number;
  col: number;
}

export interface GridArea {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

const alongAxis = (change: SheetAxisChange): AxisChange => ({
  kind: change.kind,
  at: change.at,
  count: change.count,
  last: change.axis === "row" ? EXCEL_ROWS : EXCEL_COLUMNS,
});

/** Where a 0-based index goes; null when it is deleted or pushed past the grid. */
function movedIndex(index: number, change: SheetAxisChange): number | null {
  const moved = shiftedSpan({ start: index + 1, end: index + 1 }, alongAxis(change));
  return moved === null ? null : moved.start - 1;
}

/** Where a cell goes; null when it is deleted or pushed past the grid. */
export function movedPlace<T extends GridPlace>(place: T, change: SheetAxisChange): T | null {
  const moved = movedIndex(change.axis === "row" ? place.row : place.col, change);
  if (moved === null) return null;
  return change.axis === "row" ? { ...place, row: moved } : { ...place, col: moved };
}

/** An area's span along the change's axis, 0-based. */
const spanOf = (area: GridArea, change: SheetAxisChange): [number, number] => (change.axis === "row" ? [area.top, area.bottom] : [area.left, area.right]);

const withSpan = <T extends GridArea>(area: T, change: SheetAxisChange, low: number, high: number): T =>
  change.axis === "row" ? { ...area, top: low, bottom: high } : { ...area, left: low, right: high };

/** The pieces an area's span is moved in: an insert strictly inside splits it, as the new cells are not the area's. */
function piecesOf(low: number, high: number, change: SheetAxisChange): [number, number][] {
  const at = change.at - 1;
  return change.kind === "insert" && low < at && at <= high
    ? [
        [low, at - 1],
        [at, high],
      ]
    : [[low, high]];
}

/** Where an area's cells go: moved, shrunk, split in two by an insert inside it, or none when all are gone. */
export function movedArea<T extends GridArea>(area: T, change: SheetAxisChange): T[] {
  const [low, high] = spanOf(area, change);
  return piecesOf(low, high, change).flatMap(([start, end]) => {
    const moved = shiftedSpan({ start: start + 1, end: end + 1 }, alongAxis(change));
    return moved === null ? [] : [withSpan(area, change, moved.start - 1, moved.end - 1)];
  });
}

/** The 0-based index a cell of the changed sheet had before `change`, from its index after it; null for an inserted one. */
export function indexBefore(index: number, change: SheetAxisChange): number | null {
  const at = change.at - 1;
  if (index < at) return index;
  if (change.kind === "delete") return index + change.count;
  return index < at + change.count ? null : index - change.count;
}

/** The formula `sheet` held, before `change`, at the cell now at `row`, `col`; null when none did. */
function formulaBefore(sheet: SpreadsheetSheet | undefined, row: number, col: number, change: SheetAxisChange): string | null {
  const isChanged = sheet?.name === change.sheet;
  const [beforeRow, beforeCol] = !isChanged ? [row, col] : change.axis === "row" ? [indexBefore(row, change), col] : [row, indexBefore(col, change)];
  if (beforeRow === null || beforeCol === null) return null;
  return formulaIn(sheet?.data[beforeRow]?.[beforeCol] ?? null);
}

/** How many formulas `change` wrote differently, each compared with the same cell before it; sheets in the same order. */
export function formulasRewritten(before: readonly SpreadsheetSheet[], after: readonly SpreadsheetSheet[], change: SheetAxisChange): number {
  return after.reduce(
    (count, sheet, index) =>
      count +
      sheet.data.reduce(
        (inSheet, cells, row) =>
          inSheet + cells.filter((cell, col) => formulaIn(cell) !== null && formulaIn(cell) !== formulaBefore(before[index], row, col, change)).length,
        0,
      ),
    0,
  );
}
