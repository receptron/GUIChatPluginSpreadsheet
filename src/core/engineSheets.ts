// A stored sheet as the engine calculates it: its cells in the engine's form, and the pivots it draws.

import { normalizeData, type SheetData } from "../engine";
import { readPivotTables } from "../engine/pivotTables";
import type { SpreadsheetSheet } from "./types";

/** `sheet` for the engine. `normalizeData` folds the stored cell forms (bare values, `null` gaps, flat rows). */
export function toEngineSheet(sheet: SpreadsheetSheet): SheetData {
  const { pivots } = readPivotTables(sheet.pivots);
  const data = normalizeData(sheet.data);
  return pivots.length === 0 ? { name: sheet.name, data } : { name: sheet.name, data, pivots };
}
