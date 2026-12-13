// The shown sheet downloaded as a CSV file: its calculated values, the rows its filters hide left out of SUBTOTAL and
// AGGREGATE (or its formulas), quoted as RFC 4180 writes them, with a byte-order mark so Excel opens text beyond ASCII correctly.

import type { Ref } from "vue";
import type { SpreadsheetSheet } from "../core/types";
import { csvText } from "../core/csvWrite";
import { prefersDayFirst, type SheetData } from "agentcalc/internal/index";
import { filteredEngineSheetsOf } from "../core/filteredEngineSheets";
import type { ViewColumnFilter } from "../core/viewColumnFilter";
import type { CustomFunctionSet } from "agentcalc/internal/customFunctions";
import { errorMessage as formatErrorMessage } from "agentcalc/internal/guards";
import { fileStem, sheetForExport, type DownloadOptions } from "./excelDownload";
import { csvRows } from "./sheetCsv";
import type { SheetForExport } from "./xlsxCells";

const BOM = "\uFEFF";

export interface CsvFile {
  filename: string;
  text: string;
}

/** Sheet `index` of `sheets` calculated as a download writes it, with its name; null when there is no such sheet. */
export function exportedSheetAt(sheets: SpreadsheetSheet[], index: number, options: DownloadOptions): { name: string; sheet: SheetForExport } | null {
  const engineSheets: SheetData[] = filteredEngineSheetsOf(sheets, options.customFunctions, options.filters ?? []);
  const sheet = engineSheets[index];
  return sheet === undefined ? null : { name: sheet.name, sheet: sheetForExport(sheet, engineSheets, options) };
}

/** The CSV file of sheet `index` of `sheets`, named after `title` and the sheet; null when there is no such sheet. */
export function csvFileOf(
  sheets: SpreadsheetSheet[],
  index: number,
  title: string | undefined,
  options: DownloadOptions & { withFormulas: boolean },
): CsvFile | null {
  const exported = exportedSheetAt(sheets, index, options);
  if (exported === null) return null;
  const rows = csvRows(exported.sheet, options.withFormulas);
  return { filename: `${fileStem(title)}-${fileStem(exported.name)}.csv`, text: BOM + csvText(rows) };
}

/** Saves `file` through the browser's download. */
function saveFile({ filename, text }: CsvFile): void {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

/** Download sheet `index` of `sheets` as CSV. */
export function downloadSheetCsv(...args: Parameters<typeof csvFileOf>): void {
  try {
    const file = csvFileOf(...args);
    if (file !== null) saveFile(file);
  } catch (error) {
    console.error("Failed to download CSV:", error);
    alert(`Failed to download CSV file: ${formatErrorMessage(error, "Unknown error")}`);
  }
}

/** What the View's CSV button reads when clicked. */
export interface CsvDownloadSources {
  resolvedSheets: Ref<SpreadsheetSheet[]>;
  activeSheetIndex: Ref<number>;
  title: () => string | undefined;
  customFunctions: Ref<CustomFunctionSet>;
  locale: Ref<string>;
  /** Each sheet's active filter in the workbook's form, whose rows SUBTOTAL and AGGREGATE leave out. */
  filters?: () => readonly (readonly ViewColumnFilter[])[];
}

/** The CSV button's click: the shown sheet's values, or with Shift its formulas, through `download`. */
export const csvDownloadHandler =
  (sources: CsvDownloadSources, download: typeof downloadSheetCsv = downloadSheetCsv) =>
  (event: { shiftKey: boolean }): void =>
    download(sources.resolvedSheets.value, sources.activeSheetIndex.value, sources.title(), {
      customFunctions: sources.customFunctions.value,
      preferDDMMYYYY: prefersDayFirst(sources.locale.value),
      withFormulas: event.shiftKey,
      ...(sources.filters === undefined ? {} : { filters: sources.filters() }),
    });
