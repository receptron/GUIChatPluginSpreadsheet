// The rows an opened sheet hides: by hand, and by the filter view it opens with.

import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.js";
import { hiddenSpans } from "../../src/core/axisSpans.js";
import { readSheetLayout } from "../../src/core/sheetLayout.js";
import { openingFilters, rowsFilteredOut } from "../../src/core/filteredEngineSheets.js";
import { calculatedShownTexts, calculatedValues } from "../../src/core/shownTexts.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";

export const rowsOf = (spans: readonly { first: number; last: number }[]): number[] =>
  spans.flatMap(({ first, last }) => Array.from({ length: last - first + 1 }, (_, offset) => first + offset));

/** The rows hidden by hand in `sheet`. */
export const handHidden = (sheet: SpreadsheetSheet): number[] => rowsOf(hiddenSpans(readSheetLayout(sheet).layout.rows));

/** The 0-based rows the filter `sheets[index]` opens with hides. */
export const openingFiltered = (sheets: readonly SpreadsheetSheet[], index: number): Set<number> =>
  rowsFilteredOut(
    openingFilters(sheets),
    (at) => calculatedShownTexts(sheets, at, NO_CUSTOM_FUNCTIONS),
    (at) => calculatedValues(sheets, at, NO_CUSTOM_FUNCTIONS),
  )[index] ?? new Set<number>();

/** Every row `sheets[index]` opens hiding: by hand, or by the filter it opens with. */
export function openingHidden(sheets: readonly SpreadsheetSheet[], index: number): number[] {
  const sheet = sheets[index];
  if (sheet === undefined) return [];
  return [...new Set([...handHidden(sheet), ...openingFiltered(sheets, index)])].toSorted((a, b) => a - b);
}
