// A stored sheet as the engine calculates it: its cells in the engine's form, the names it defines, the pivots it draws, and its array formulas.

import { normalizeData, type SheetData } from "../engine";
import { nameSpecsOf } from "../engine/definedNames";
import { readPivotTables } from "../engine/pivotTables";
import type { SpreadsheetSheet } from "./types";

/** `sheet` for the engine. `normalizeData` folds the stored cell forms (bare values, `null` gaps, flat rows). */
export function toEngineSheet(sheet: SpreadsheetSheet): SheetData {
  const names = nameSpecsOf(sheet.names);
  const { pivots } = readPivotTables(sheet.pivots);
  const data = normalizeData(sheet.data);
  const { arrayFormulas } = sheet;
  const asides = { ...(names.length === 0 ? {} : { names }), ...(pivots.length === 0 ? {} : { pivots }) };
  return { name: sheet.name, data, ...asides, ...(arrayFormulas === undefined ? {} : { arrayFormulas }) };
}
