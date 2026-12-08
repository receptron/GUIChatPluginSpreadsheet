// A stored sheet as the engine calculates it: its cells in the engine's form, and the rows it hides.

import { normalizeData, type SheetData } from "../engine";
import { hiddenSpans } from "./axisSpans";
import { readSheetLayout } from "./sheetLayout";
import type { SpreadsheetSheet } from "./types";

/** `sheet` for the engine. `normalizeData` folds the stored cell forms (bare values, `null` gaps, flat rows). */
export function toEngineSheet(sheet: SpreadsheetSheet): SheetData {
  const data = normalizeData(sheet.data);
  const hiddenRows = hiddenSpans(readSheetLayout(sheet).layout.rows);
  return hiddenRows.length === 0 ? { name: sheet.name, data } : { name: sheet.name, data, hiddenRows };
}
