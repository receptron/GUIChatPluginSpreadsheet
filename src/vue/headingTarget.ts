// What a right-click on a row number or a column letter offers: insert rows above or below (columns left or
// right) and delete them. The rows or columns are the selection's when it covers the one clicked, as Excel
// inserts as many as are selected, else the one clicked. Indexes are 0-based here, 1-based in a change. Pure.

import { indexToColumn } from "agentcalc/internal/parser";
import { movedPlace } from "../core/axisEditTracking";
import type { SheetAxisChange } from "agentcalc/internal/referenceShift";
import type { CellRange } from "./selection";
import { columnFromHeadingId, rowFromHeadingId, type CellCoord } from "./sheetHeadings";

/** Rows or columns a heading menu acts on: the first one, 0-based, and how many. */
export interface HeadingTarget {
  axis: SheetAxisChange["axis"];
  first: number;
  count: number;
}

export type HeadingAction = "insertBefore" | "insertAfter" | "delete";

export const HEADING_ACTIONS: readonly HeadingAction[] = ["insertBefore", "insertAfter", "delete"];

/** The selection's span along `axis`, 0-based and inclusive. */
const spanAlong = (range: CellRange, axis: SheetAxisChange["axis"]): [number, number] =>
  axis === "row" ? [range.top, range.bottom] : [range.left, range.right];

/** The rows or columns a right-click on the heading with id `id` names, or null when `id` is no heading's. */
export function headingTargetOf(id: string, selection: CellRange | null): HeadingTarget | null {
  const row = rowFromHeadingId(id);
  const col = columnFromHeadingId(id);
  const axis: SheetAxisChange["axis"] | null = row !== null ? "row" : col !== null ? "column" : null;
  const clicked = row ?? col;
  if (axis === null || clicked === null) return null;
  const [low, high] = selection === null ? [clicked, clicked] : spanAlong(selection, axis);
  const covers = low <= clicked && clicked <= high;
  return covers ? { axis, first: low, count: high - low + 1 } : { axis, first: clicked, count: 1 };
}

/** The change an action on `target` of sheet `sheet` makes. */
export function headingChange(target: HeadingTarget, action: HeadingAction, sheet: string): SheetAxisChange {
  const at = action === "insertAfter" ? target.first + target.count + 1 : target.first + 1;
  return { sheet, axis: target.axis, kind: action === "delete" ? "delete" : "insert", at, count: target.count };
}

/** The rows or columns a target names, as Excel writes them: `5`, `5:7`, `B`, `B:C`. */
export function headingLabel(target: HeadingTarget): string {
  const name = (index: number): string => (target.axis === "row" ? String(index + 1) : indexToColumn(index));
  const [first, last] = [name(target.first), name(target.first + target.count - 1)];
  return target.count === 1 ? first : `${first}:${last}`;
}

/** Where `cell` is after `change`: moved with its row or column, or, when that was deleted, the cell that came after it. */
export function placeAfterChange(cell: CellCoord, change: SheetAxisChange): CellCoord {
  const moved = movedPlace(cell, change);
  if (moved !== null) return moved;
  return change.axis === "row" ? { ...cell, row: change.at - 1 } : { ...cell, col: change.at - 1 };
}
