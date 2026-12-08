// A stored sheet as the engine calculates it: its cells in the engine's form, the tables it holds and the pivots it draws.

import { normalizeData, type SheetData } from "../engine";
import { readPivotTables } from "../engine/pivotTables";
import { tableSpecsOf } from "../engine/tables";
import type { SpreadsheetSheet } from "./types";

/** `sheet` for the engine. `normalizeData` folds the stored cell forms (bare values, `null` gaps, flat rows). */
export function toEngineSheet(sheet: SpreadsheetSheet): SheetData {
  const { pivots } = readPivotTables(sheet.pivots);
  const tables = tableSpecsOf(sheet.tables);
  return {
    name: sheet.name,
    data: normalizeData(sheet.data),
    ...(tables.length === 0 ? {} : { tables }),
    ...(pivots.length === 0 ? {} : { pivots }),
  };
}
