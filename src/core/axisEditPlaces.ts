// Where cells and areas an earlier edit of the same call wrote or cleared stand after rows or columns
// of their sheet are inserted or deleted: they move with their cells, so a later edit names them where
// they now are. Rows and columns 0-based. Pure.

import { shiftedSpan } from "../engine/axisShift";
import { gridAxisChange, type SheetAxisChange } from "../engine/referenceShift";
import type { CellArea } from "./errorOrigins";

/** Where a 0-based row or column goes; null when it is deleted or pushed past the grid. */
function movedIndex(index: number, change: SheetAxisChange): number | null {
  const span = shiftedSpan({ start: index + 1, end: index + 1 }, gridAxisChange(change));
  return span === null ? null : span.start - 1;
}

/** A cell moved with the change; null when it is gone. */
export function movedPlace<T extends { row: number; col: number }>(place: T, change: SheetAxisChange): T | null {
  const index = movedIndex(change.axis === "row" ? place.row : place.col, change);
  if (index === null) return null;
  return change.axis === "row" ? { ...place, row: index } : { ...place, col: index };
}

/** The 1-based spans an area's cells fall into: two when rows or columns are inserted strictly inside it, which are not its cells. */
function piecesOf(low: number, high: number, change: SheetAxisChange): { start: number; end: number }[] {
  const splits = change.kind === "insert" && low < change.at && change.at <= high;
  return splits
    ? [
        { start: low, end: change.at - 1 },
        { start: change.at, end: high },
      ]
    : [{ start: low, end: high }];
}

/** An area's cells after the change, as areas: none when all are gone, two when inserted rows or columns split it. */
export function movedAreas(area: CellArea, change: SheetAxisChange): CellArea[] {
  const [low, high] = change.axis === "row" ? [area.top, area.bottom] : [area.left, area.right];
  return piecesOf(low + 1, high + 1, change).flatMap((piece) => {
    const span = shiftedSpan(piece, gridAxisChange(change));
    if (span === null) return [];
    const [first, last] = [span.start - 1, span.end - 1];
    return [change.axis === "row" ? { ...area, top: first, bottom: last } : { ...area, left: first, right: last }];
  });
}
