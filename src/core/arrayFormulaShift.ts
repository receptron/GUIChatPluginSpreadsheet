// A sheet's array formulas (Ctrl+Shift+Enter) when rows or columns are inserted or deleted, as Excel moves them:
// a range moves with its cells, a delete covering a whole range removes it, and a change that would cut through
// one is refused, as Excel refuses to change part of an array. Pure.

import { arrayFormulaRanges, arrayRangeText, type ArrayFormulaRange } from "agentcalc/internal/arrayFormulaRanges";
import { shiftedSpan } from "agentcalc/internal/axisShift";
import { EXCEL_COLUMNS, EXCEL_ROWS } from "agentcalc/internal/excelGrid";
import type { SheetAxisChange } from "agentcalc/internal/referenceShift";

/** The 1-based rows or columns a range covers along the change's axis. */
const spanOf = (range: ArrayFormulaRange, change: SheetAxisChange): { low: number; high: number } =>
  change.axis === "row" ? { low: range.row + 1, high: range.row + range.rows } : { low: range.col + 1, high: range.col + range.columns };

/** Whether `change` would cut through `range`: insert inside it, or delete part of it and not all. */
function cuts(range: ArrayFormulaRange, change: SheetAxisChange): boolean {
  const { low, high } = spanOf(range, change);
  if (change.kind === "insert") return change.at > low && change.at <= high;
  const blockEnd = change.at + change.count - 1;
  const overlaps = change.at <= high && blockEnd >= low;
  return overlaps && !(change.at <= low && blockEnd >= high);
}

/** Why `change` cannot be made on a sheet with `arrayFormulas`, or null. */
export function arrayFormulaCut(arrayFormulas: unknown, change: SheetAxisChange): string | null {
  const cut = [...arrayFormulaRanges(arrayFormulas).values()].find((range) => cuts(range, change));
  if (cut === undefined) return null;
  return `it would change part of the array formula over ${arrayRangeText(cut)}, which Excel does not allow; change the whole range or none of it`;
}

/** `range` after `change`, which does not cut it; null when it is deleted or pushed off the grid. */
function shiftedRange(range: ArrayFormulaRange, change: SheetAxisChange): ArrayFormulaRange | null {
  const { low, high } = spanOf(range, change);
  const last = change.axis === "row" ? EXCEL_ROWS : EXCEL_COLUMNS;
  const span = shiftedSpan({ start: low, end: high }, { kind: change.kind, at: change.at, count: change.count, last });
  if (span === null || span.end - span.start !== high - low) return null;
  return change.axis === "row" ? { ...range, row: span.start - 1 } : { ...range, col: span.start - 1 };
}

/** A sheet's array formulas after `change`, which `arrayFormulaCut` allows. */
export const withArrayFormulasShifted = (arrayFormulas: unknown, change: SheetAxisChange): string[] =>
  [...arrayFormulaRanges(arrayFormulas).values()].flatMap((range) => {
    const moved = shiftedRange(range, change);
    return moved === null ? [] : [arrayRangeText(moved)];
  });
