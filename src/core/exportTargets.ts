// Each file a call's `export` asks for, matched to the workbook it writes: a .csv or JSON file to the sheet it names, as Excel
// matches sheet names without case, or to the only sheet. Checked before the workbook is written. Pure.

import { sheetIndexMatching } from "agentcalc/internal/sheetNames";
import { cutText } from "./cutText";
import { listedFew } from "./listedFew";
import { isWholeWorkbook, type ExportFormat, type ExportRequest } from "./exportRequest";

export interface ExportTarget {
  file: string;
  format: ExportFormat;
  /** The sheet a .csv or JSON file writes, by position; null for an .xlsx or .ods, which writes them all. */
  sheetIndex: number | null;
}

const sheetList = (names: readonly string[]): string =>
  listedFew(
    names.map((name) => `"${cutText(name)}"`),
    ", ",
  );

/** The sheet a .csv or JSON request writes, or throws the sentence saying why it names none. */
function sheetIndexOf(request: ExportRequest, names: readonly string[]): number {
  const where = `export "${cutText(request.file)}"`;
  if (request.sheet === null) {
    if (names.length === 1) return 0;
    throw new Error(`${where}: the workbook has ${names.length} sheets, so a .${request.format} file needs sheet, one of ${sheetList(names)}`);
  }
  const index = sheetIndexMatching(names, request.sheet);
  if (index < 0) throw new Error(`${where}: there is no sheet "${cutText(request.sheet)}"; the sheets are ${sheetList(names)}`);
  return index;
}

/** `requests` matched to the workbook whose sheets are named `names`, or throws the sentence about the first that names no sheet. */
export const exportTargets = (requests: readonly ExportRequest[], names: readonly string[]): ExportTarget[] =>
  requests.map((request) => ({
    file: request.file,
    format: request.format,
    sheetIndex: isWholeWorkbook(request.format) ? null : sheetIndexOf(request, names),
  }));
