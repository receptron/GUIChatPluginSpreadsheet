// A stored sheet as the engine calculates it: its cells in the engine's form, the pivots it draws, its array formulas and the rows it hides.

import { normalizeData, type SheetData } from "../engine";
import { readPivotTables } from "../engine/pivotTables";
import { hiddenSpans } from "./axisSpans";
import { readSheetLayout } from "./sheetLayout";
import type { SpreadsheetSheet } from "./types";

/** `sheet` for the engine. `normalizeData` folds the stored cell forms (bare values, `null` gaps, flat rows). */
export function toEngineSheet(sheet: SpreadsheetSheet): SheetData {
  const { pivots } = readPivotTables(sheet.pivots);
  const { arrayFormulas } = sheet;
  const hiddenRows = hiddenSpans(readSheetLayout(sheet).layout.rows);
  return {
    name: sheet.name,
    data: normalizeData(sheet.data),
    ...(pivots.length === 0 ? {} : { pivots }),
    ...(arrayFormulas === undefined ? {} : { arrayFormulas }),
    ...(hiddenRows.length === 0 ? {} : { hiddenRows }),
  };
}
