// A stored sheet as the engine calculates it: its cells in the engine's form, the pivots and data tables it draws, and its array formulas.

import { normalizeData, type SheetData } from "../engine";
import { readPivotTables } from "../engine/pivotTables";
import { readDataTables } from "../engine/dataTables";
import type { SpreadsheetSheet } from "./types";

/** `sheet` for the engine. `normalizeData` folds the stored cell forms (bare values, `null` gaps, flat rows). */
export function toEngineSheet(sheet: SpreadsheetSheet): SheetData {
  const { pivots } = readPivotTables(sheet.pivots);
  const { tables } = readDataTables(sheet.dataTables);
  const data = normalizeData(sheet.data);
  const { arrayFormulas } = sheet;
  return {
    name: sheet.name,
    data,
    ...(pivots.length === 0 ? {} : { pivots }),
    ...(tables.length === 0 ? {} : { dataTables: tables }),
    ...(arrayFormulas === undefined ? {} : { arrayFormulas }),
  };
}
