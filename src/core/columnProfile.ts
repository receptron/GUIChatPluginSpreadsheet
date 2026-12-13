// What one column of a table holds, as pandas' describe() and info() give it: its kinds of cell, its
// blanks, errors and formulas, how many distinct values, and for numbers, dates and text a summary.

import { isSpreadsheetErrorValue } from "agentcalc/internal/spreadsheet-errors";

/** How many distinct texts a column profile keeps, in the order they first appear. */
export const PROFILE_TEXT_SAMPLES = 3;

export type CellClass = "number" | "date" | "text" | "logical" | "error";
export type CellCounts = Record<CellClass | "blank", number>;

/** A data cell of a column: its calculated value, and what is known of it as written. */
export interface ProfiledCell {
  value: unknown;
  blank: boolean;
  formula: boolean;
  /** A number to read as a date: its format is a date format, or it was written as date text. */
  date: boolean;
}

interface NumberSummary {
  min: number;
  max: number;
  mean: number;
}

export interface ColumnProfile {
  counts: CellCounts;
  formulas: number;
  distinct: number;
  /** Over the column's numbers that are not dates, or null when there are none. */
  numbers: NumberSummary | null;
  /** The earliest and latest of its dates as serials, or null when there are none. */
  dates: { earliest: number; latest: number } | null;
  /** Its first distinct texts. */
  texts: string[];
}

export type ColumnKind = CellClass | "empty" | "mixed";

const VALUE_CLASSES: readonly CellClass[] = ["number", "date", "text", "logical"];

export function classOf(cell: ProfiledCell): CellClass | "blank" {
  if (cell.blank) return "blank";
  if (isSpreadsheetErrorValue(cell.value)) return "error";
  if (typeof cell.value === "number") return cell.date ? "date" : "number";
  return typeof cell.value === "boolean" ? "logical" : "text";
}

/** The one kind of value a column holds, errors aside; "mixed" for more than one, "error" for errors only. */
export function columnKind(counts: CellCounts): ColumnKind {
  const present = VALUE_CLASSES.filter((each) => counts[each] > 0);
  if (present.length > 1) return "mixed";
  if (present.length === 1) return present[0] ?? "mixed";
  return counts.error > 0 ? "error" : "empty";
}

/** Each value's class and value, so `1` and `"1"` are two values and a date equals its serial. */
const distinctKey = (cell: ProfiledCell, cls: CellClass): string => {
  const family = cls === "date" ? "number" : cls;
  return `${family}:${isSpreadsheetErrorValue(cell.value) ? cell.value.code : String(cell.value)}`;
};

function summary(values: number[]): NumberSummary | null {
  if (values.length === 0) return null;
  // Each value is divided first, so a sum of numbers near the largest double cannot overflow.
  const mean = values.reduce((total, value) => total + value / values.length, 0);
  const min = values.reduce((least, value) => Math.min(least, value), Infinity);
  const max = values.reduce((most, value) => Math.max(most, value), -Infinity);
  return { min, max, mean };
}

const valuesOf = (cells: ProfiledCell[], classes: readonly (CellClass | "blank")[], cls: CellClass): number[] =>
  cells.flatMap((cell, index) => (classes[index] === cls && typeof cell.value === "number" ? [cell.value] : []));

const firstTexts = (cells: ProfiledCell[], classes: readonly (CellClass | "blank")[]): string[] =>
  [...new Set(cells.flatMap((cell, index) => (classes[index] === "text" ? [String(cell.value)] : [])))].slice(0, PROFILE_TEXT_SAMPLES);

/** The profile of a column's data cells. */
export function columnProfile(cells: ProfiledCell[]): ColumnProfile {
  const classes = cells.map(classOf);
  const counts: CellCounts = { number: 0, date: 0, text: 0, logical: 0, error: 0, blank: 0 };
  classes.forEach((cls) => (counts[cls] += 1));
  const keys = new Set(
    cells.flatMap((cell, index) => {
      const cls = classes[index];
      return cls === undefined || cls === "blank" ? [] : [distinctKey(cell, cls)];
    }),
  );
  const dates = summary(valuesOf(cells, classes, "date"));
  return {
    counts,
    formulas: cells.filter((cell) => cell.formula).length,
    distinct: keys.size,
    numbers: summary(valuesOf(cells, classes, "number")),
    dates: dates === null ? null : { earliest: dates.min, latest: dates.max },
    texts: firstTexts(cells, classes),
  };
}
