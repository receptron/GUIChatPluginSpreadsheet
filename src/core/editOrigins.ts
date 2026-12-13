// Where a sheet of an edited workbook came from, and where one of its cells stood before the edits:
// the rows and columns an edit inserted or deleted are unwound, last first. Rows and columns are
// 0-based here; a change's `at` is 1-based, as axisShift.ts reads it. Pure.

import type { SheetAxisChange } from "agentcalc/internal/referenceShift";
import type { GridPlace } from "./axisEditTracking";

/** A sheet of the edited workbook: its index before the edits (null for a sheet they added), and
 *  the rows and columns they inserted or deleted on it, in order. */
export interface SheetOrigin {
  before: number | null;
  axisChanges: SheetAxisChange[];
}

/** Where a 0-based index stood before `change`; null for an index the change inserted. */
function indexBefore(index: number, { kind, at, count }: SheetAxisChange): number | null {
  const first = at - 1;
  if (index < first) return index;
  if (kind === "delete") return index + count;
  return index < first + count ? null : index - count;
}

/** Where a place stood before `change`; null when the change inserted it. */
function placeBeforeChange<T extends GridPlace>(place: T, change: SheetAxisChange): T | null {
  const index = indexBefore(change.axis === "row" ? place.row : place.col, change);
  if (index === null) return null;
  return change.axis === "row" ? { ...place, row: index } : { ...place, col: index };
}

/** Where a cell of the sheet `origin` describes stood before the edits; null when it was not there:
 *  on a sheet they added, or in rows or columns they inserted. */
export function placeBefore<T extends GridPlace>(origin: SheetOrigin, place: T): T | null {
  if (origin.before === null) return null;
  return origin.axisChanges.reduceRight<T | null>((at, change) => (at === null ? null : placeBeforeChange(at, change)), place);
}

/** Each sheet of an unedited workbook is its own origin. */
export const unchangedOrigins = (sheetCount: number): SheetOrigin[] => Array.from({ length: sheetCount }, (_, before) => ({ before, axisChanges: [] }));
