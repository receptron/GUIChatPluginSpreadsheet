// A sheet's array formulas (Ctrl+Shift+Enter) under an edit's writes and clears, as Excel guards them: a value
// written into part of an array is refused, a formula written at the array's top-left cell re-enters it over the
// same range, a clear covering the whole range removes it, and a clear cutting through one is refused. Pure.

import { arrayFormulaRanges, arrayRangeText, type ArrayFormulaRange } from "agentcalc/internal/arrayFormulaRanges";
import type { CellWrite } from "./editRequests";
import type { CellArea } from "./errorOrigins";

const isFormulaText = (value: unknown): boolean => typeof value === "string" && value.startsWith("=");

const covers = (range: ArrayFormulaRange, row: number, col: number): boolean =>
  range.row <= row && row < range.row + range.rows && range.col <= col && col < range.col + range.columns;

const partProblem = (range: ArrayFormulaRange, fix: string): string =>
  `it would change part of the array formula over ${arrayRangeText(range)}, which Excel does not allow; ${fix}`;

/** Why writing `write` at `row`, `col` cannot be done on a sheet with `arrayFormulas`, or null. A format or
 *  style alone is not a change of the array's values, so it is let through. */
export function arrayWriteProblem(arrayFormulas: unknown, row: number, col: number, write: CellWrite): string | null {
  if (write.v === undefined) return null;
  const range = [...arrayFormulaRanges(arrayFormulas).values()].find((each) => covers(each, row, col));
  if (range === undefined) return null;
  const reentered = range.row === row && range.col === col && isFormulaText(write.v);
  return reentered ? null : partProblem(range, "clear the whole range first, or write a formula at its top-left cell");
}

const insideArea = (range: ArrayFormulaRange, area: CellArea): boolean =>
  area.top <= range.row && range.row + range.rows - 1 <= area.bottom && area.left <= range.col && range.col + range.columns - 1 <= area.right;

const overlapsArea = (range: ArrayFormulaRange, area: CellArea): boolean =>
  range.row <= area.bottom && area.top <= range.row + range.rows - 1 && range.col <= area.right && area.left <= range.col + range.columns - 1;

/** Why clearing `area` (or another change `advice` names) cannot be done on a sheet with `arrayFormulas`, or null. */
export function arrayClearProblem(arrayFormulas: unknown, area: CellArea, advice = "clear the whole range or none of it"): string | null {
  const cut = [...arrayFormulaRanges(arrayFormulas).values()].find((range) => overlapsArea(range, area) && !insideArea(range, area));
  return cut === undefined ? null : partProblem(cut, advice);
}

/** A sheet's array formulas after clearing `area`, which `arrayClearProblem` allows: those it covers are gone. */
export const withArrayFormulasCleared = (arrayFormulas: unknown, area: CellArea): string[] =>
  [...arrayFormulaRanges(arrayFormulas).values()].filter((range) => !insideArea(range, area)).map(arrayRangeText);
