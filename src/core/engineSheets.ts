// A stored sheet as the engine calculates it: its cells in the engine's form, and the names it defines.

import { normalizeData, type SheetData } from "../engine";
import { nameSpecsOf } from "../engine/definedNames";
import type { SpreadsheetSheet } from "./types";

/** `sheet` for the engine. `normalizeData` folds the stored cell forms (bare values, `null` gaps, flat rows). */
export function toEngineSheet(sheet: SpreadsheetSheet): SheetData {
  const names = nameSpecsOf(sheet.names);
  const data = normalizeData(sheet.data);
  return names.length === 0 ? { name: sheet.name, data } : { name: sheet.name, data, names };
}
