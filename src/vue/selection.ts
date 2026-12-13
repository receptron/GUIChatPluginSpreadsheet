// A rectangle of cells the person selected, and what the status line says about it: the count of
// cells that hold something, and the sum, average, minimum and maximum of its numbers. Read from
// calculated values, not display text, so `$1,234.50` is 1234.5 and a date its serial.

import { isSpreadsheetErrorValue } from "agentcalc/internal/spreadsheet-errors";
import type { SelectionLabels } from "../lang/messages";
import type { CellCoord } from "./sheetHeadings";

/** A rectangle of cells, rows and columns 0-based and inclusive. */
export interface CellRange {
  top: number;
  left: number;
  bottom: number;
  right: number;
}

export interface SelectionStats {
  /** Cells holding anything: a number, text, a logical value or an error. */
  count: number;
  /** Cells holding a number. */
  numbers: number;
  sum: number;
  /** null when the selection holds no number. */
  average: number | null;
  min: number | null;
  max: number | null;
  /** Cells holding an error, which count as something but not as a number. */
  errors: number;
}

/** The rectangle with `a` and `b` at opposite corners. */
export const rangeBetween = (a: CellCoord, b: CellCoord): CellRange => ({
  top: Math.min(a.row, b.row),
  left: Math.min(a.col, b.col),
  bottom: Math.max(a.row, b.row),
  right: Math.max(a.col, b.col),
});

/** Whether the range is more than one cell, which is when a status line is worth showing. */
export const isMultiCell = (range: CellRange): boolean => range.bottom > range.top || range.right > range.left;

/** The cells of the range that `values` holds, row by row; cells past the data are not listed. */
export const cellsIn = (range: CellRange, values: readonly (readonly unknown[])[]): CellCoord[] =>
  values
    .slice(range.top, range.bottom + 1)
    .flatMap((cells, offset) => cells.slice(range.left, range.right + 1).map((_, column) => ({ row: range.top + offset, col: range.left + column })));

const holdsSomething = (value: unknown): boolean => value !== null && value !== undefined && value !== "";

const isCountedNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

/** What the status line reports for `range` over the calculated `values`. */
export function selectionStats(values: readonly (readonly unknown[])[], range: CellRange): SelectionStats {
  const inRange = cellsIn(range, values).map(({ row, col }) => values[row]?.[col]);
  const numbers = inRange.filter(isCountedNumber);
  const sum = numbers.reduce((total, value) => total + value, 0);
  return {
    count: inRange.filter(holdsSomething).length,
    numbers: numbers.length,
    sum,
    average: numbers.length === 0 ? null : sum / numbers.length,
    // A reduce, not Math.min(...numbers): spreading a large selection overflows the call stack.
    min: numbers.length === 0 ? null : numbers.reduce((least, value) => Math.min(least, value)),
    max: numbers.length === 0 ? null : numbers.reduce((most, value) => Math.max(most, value)),
    errors: inRange.filter(isSpreadsheetErrorValue).length,
  };
}

/** One item of the status line, such as `Sum` and `1,234.5`. */
export interface SummaryItem {
  label: string;
  value: string;
}

// The digits Excel keeps for a number: every digit a person can enter shows, and float noise past
// them (0.30000000000000004) does not.
const SIGNIFICANT_DIGITS = 15;

/** The status line's items, numbers written in `locale`. Sum, average, minimum and maximum appear only
 *  when the selection holds a number, and the error count only when it holds an error. */
export function selectionSummary(stats: SelectionStats, labels: SelectionLabels, locale: string): SummaryItem[] {
  const format = new Intl.NumberFormat(locale, { maximumSignificantDigits: SIGNIFICANT_DIGITS }).format;
  const items: SummaryItem[] = [{ label: labels.count, value: format(stats.count) }];
  const numeric: [string, number | null][] = [
    [labels.sum, stats.numbers > 0 ? stats.sum : null],
    [labels.average, stats.average],
    [labels.min, stats.min],
    [labels.max, stats.max],
  ];
  numeric.forEach(([label, value]) => {
    if (value !== null) items.push({ label, value: format(value) });
  });
  if (stats.errors > 0) items.push({ label: labels.errors, value: format(stats.errors) });
  return items;
}
