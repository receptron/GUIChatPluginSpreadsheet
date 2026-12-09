// The reply's sentence about the settings a call gave: how the workbook now reads dates and typed numbers. Pure.

import type { CsvNumberFormat } from "./csvNumbers";
import { readsAsFormulaMarks } from "./localeNumberCells";
import { settingsDayFirst, type WorkbookSettings } from "./workbookSettings";

function dateOrderSaid(settings: WorkbookSettings): string {
  const dayFirst = settingsDayFirst(settings);
  if (dayFirst === null) return "dates such as 03/04/2025 read as the viewer's locale writes them";
  return dayFirst ? "dates such as 03/04/2025 read day first (3 April)" : "dates such as 03/04/2025 read month first (March 4)";
}

function numbersSaid(format: CsvNumberFormat | null): string {
  if (format === null || readsAsFormulaMarks(format)) return "";
  const thousands = format.thousands === null ? "" : ` and ${JSON.stringify(format.thousands)} between thousands`;
  return ` Numbers typed as text, and CSV files without csv.decimal, read with ${JSON.stringify(format.decimal)} as the decimal mark${thousands}; formulas still write numbers as 1234.5, with commas between arguments.`;
}

/** The sentence about `settings`, the workbook's after a call gave some; `format` is the locale's number format, or null without a locale. */
export function workbookSettingsNote(settings: WorkbookSettings, format: CsvNumberFormat | null): string {
  const locale = settings.locale === undefined ? "no locale" : `locale ${JSON.stringify(settings.locale)}`;
  return ` Workbook settings: ${locale}; ${dateOrderSaid(settings)}.${numbersSaid(format)}`;
}
