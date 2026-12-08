// A stored sheet as the engine calculates it: its cells in the engine's form, the names it defines and the pivots it draws.

import { normalizeData, type SheetData } from "../engine";
import { nameSpecsOf } from "../engine/definedNames";
import { readPivotTables } from "../engine/pivotTables";
import type { SpreadsheetSheet } from "./types";

/** `sheet` for the engine. `normalizeData` folds the stored cell forms (bare values, `null` gaps, flat rows). */
export function toEngineSheet(sheet: SpreadsheetSheet): SheetData {
  const names = nameSpecsOf(sheet.names);
  const { pivots } = readPivotTables(sheet.pivots);
  const data = normalizeData(sheet.data);
  return { name: sheet.name, data, ...(names.length === 0 ? {} : { names }), ...(pivots.length === 0 ? {} : { pivots }) };
}
