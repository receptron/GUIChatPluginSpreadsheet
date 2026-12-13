// A sheet's pivots after a structural edit, moved as the cells they name move: the `source` range (on any
// sheet) grows, shrinks or moves as a range in a formula does and is `#REF!` once its cells or its sheet are
// gone, so the reply names the pivot; the `at` cell moves with its cell, and the pivot is removed when that
// cell is deleted, as a spill formula is. Pure.

import { isRecord } from "agentcalc/internal/guards";
import { withReferencesShifted, type FormulaHome, type SheetAxisChange } from "agentcalc/internal/referenceShift";
import { withSheetChange, type SheetChange } from "agentcalc/internal/sheetReferenceEdit";

const DELETED = "#REF!";

/** Range text rewritten as a formula's reference would be; anything that is not text kept as it is. */
function rewrittenRange(raw: unknown, rewrite: (formula: string) => string): unknown {
  return typeof raw === "string" ? rewrite(`=${raw}`).slice(1) : raw;
}

/** Whether a rewrite turned `before` into a deleted reference. */
const becameDeleted = (before: unknown, after: unknown): boolean => typeof after === "string" && after !== before && after.trim().endsWith(DELETED);

/** One pivot after the axis change, in a list; an empty list when its anchor cell is deleted. An entry that is not an object is kept. */
function shiftedPivot(pivot: unknown, home: FormulaHome, change: SheetAxisChange): unknown[] {
  if (!isRecord(pivot)) return [pivot];
  const shift = (formula: string): string => withReferencesShifted(formula, home, change);
  const at = rewrittenRange(pivot["at"], shift);
  if (becameDeleted(pivot["at"], at)) return [];
  const moved = "at" in pivot ? { at } : {};
  return [{ ...pivot, ...("source" in pivot ? { source: rewrittenRange(pivot["source"], shift) } : {}), ...moved }];
}

/** `raw` (a sheet's `pivots`, standing on `home.sheet`) after rows or columns change; anything not a list kept as it is. */
export function shiftedPivots(raw: unknown, home: FormulaHome, change: SheetAxisChange): unknown {
  return Array.isArray(raw) ? raw.flatMap((pivot) => shiftedPivot(pivot, home, change)) : raw;
}

/** `raw` (a sheet's `pivots`) with each source's sheet prefix following a sheet rename or delete. */
export function pivotsAfterSheetChange(raw: unknown, sheetNames: readonly string[], change: SheetChange): unknown {
  if (!Array.isArray(raw)) return raw;
  const rewrite = (formula: string): string => withSheetChange(formula, sheetNames, change);
  return raw.map((pivot) => (isRecord(pivot) && "source" in pivot ? { ...pivot, source: rewrittenRange(pivot["source"], rewrite) } : pivot));
}
