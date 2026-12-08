// A stored sheet as the engine calculates it: its cells in the engine's form, and the tables it holds.

import { normalizeData, type SheetData } from "../engine";
import { tableSpecsOf } from "../engine/tables";
import type { SpreadsheetSheet } from "./types";

/** `sheet` for the engine. `normalizeData` folds the stored cell forms (bare values, `null` gaps, flat rows). */
export function toEngineSheet(sheet: SpreadsheetSheet): SheetData {
  const tables = tableSpecsOf(sheet.tables);
  const data = normalizeData(sheet.data);
  return tables.length === 0 ? { name: sheet.name, data } : { name: sheet.name, data, tables };
}
