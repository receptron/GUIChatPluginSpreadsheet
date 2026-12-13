// A stored sheet as the engine calculates it: its cells in the engine's form, the names it defines, the tables it holds,
// the pivots and data tables it draws, its array formulas, the rows it hides, and the workbook's iterative-calculation
// setting when it holds it.

import { normalizeData, type SheetData } from "agentcalc/internal/index";
import { nameSpecsOf } from "agentcalc/internal/definedNames";
import { readPivotTables } from "agentcalc/internal/pivotTables";
import { readDataTables } from "agentcalc/internal/dataTables";
import { tableSpecsOf } from "agentcalc/internal/tables";
import { hiddenSpans } from "./axisSpans";
import { readSheetLayout } from "./sheetLayout";
import type { SpreadsheetSheet } from "./types";
import { settingsDayFirst, settingsMonthFirst, workbookSettingsOf, type WorkbookSettings } from "./workbookSettings";
import { isKnownLocale, localeNumberFormat } from "./localeNumberMarks";
import { withLocaleNumbers } from "./localeNumberCells";

/** `sheet` for the engine. `normalizeData` folds the stored cell forms (bare values, `null` gaps, flat rows). */
export function toEngineSheet(sheet: SpreadsheetSheet): SheetData {
  const names = nameSpecsOf(sheet.names);
  const { pivots } = readPivotTables(sheet.pivots);
  const tables = tableSpecsOf(sheet.tables);
  const dataTables = readDataTables(sheet.dataTables).tables;
  const { arrayFormulas, iterativeCalculation } = sheet;
  const hiddenRows = hiddenSpans(readSheetLayout(sheet).layout.rows);
  return {
    name: sheet.name,
    data: normalizeData(sheet.data),
    ...(names.length === 0 ? {} : { names }),
    ...(tables.length === 0 ? {} : { tables }),
    ...(pivots.length === 0 ? {} : { pivots }),
    ...(dataTables.length === 0 ? {} : { dataTables }),
    ...(arrayFormulas === undefined ? {} : { arrayFormulas }),
    ...(hiddenRows.length === 0 ? {} : { hiddenRows }),
    ...(iterativeCalculation === undefined ? {} : { iterativeCalculation }),
  };
}

/** `sheet` for the engine read as `settings` say: typed numbers in the locale's marks, and the date order the
 *  engine then takes over the calculation's own. */
function settledEngineSheet(sheet: SpreadsheetSheet, settings: WorkbookSettings): SheetData {
  const { locale } = settings;
  const typed = locale === undefined ? sheet : { ...sheet, data: withLocaleNumbers(sheet.data, localeNumberFormat(locale)) };
  const dayFirst = settingsDayFirst(settings);
  const monthFirst = settingsMonthFirst(settings) ? { monthFirstDates: true } : {};
  return { ...toEngineSheet(typed), ...(dayFirst === null ? {} : { preferDDMMYYYY: dayFirst }), ...monthFirst };
}

/** The workbook for the engine, every sheet read as the workbook's settings say (workbookSettings.ts). */
export function engineSheetsOf(sheets: readonly SpreadsheetSheet[]): SheetData[] {
  const settings = workbookSettingsOf(sheets, isKnownLocale);
  return sheets.map((sheet) => settledEngineSheet(sheet, settings));
}
