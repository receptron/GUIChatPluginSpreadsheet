// The workbook as an OpenDocument spreadsheet (.ods): built from the same SheetJS workbook the Excel download writes
// (workbookForExcel), so a cell holds the same value, number format and formula, then written as ODS
// (odsWorkbookWrite.ts) with each sheet's merged cells, column widths, row heights and hidden rows and columns.

import * as XLSX from "xlsx";
import type { SpreadsheetSheet } from "../core/types";
import { readSheetLayout } from "../core/sheetLayout";
import { errorMessage as formatErrorMessage } from "agentcalc/internal/guards";
import { odsContentXml, odsPackage, type OdsReport, type WrittenName } from "../core/odsWorkbookWrite";
import type { CellBlock, TableSource } from "../core/odsTableWrite";
import type { WrittenCell } from "../core/odsCells";
import { fileStem, saveBytes, workbookForExcel, type DownloadOptions } from "./excelDownload";

const ODS_TYPE = "application/vnd.oasis.opendocument.spreadsheet";

const blockOf = (range: XLSX.Range): CellBlock => ({ top: range.s.r, left: range.s.c, bottom: range.e.r, right: range.e.c });

const isWrittenCell = (value: unknown): value is WrittenCell => typeof value === "object" && value !== null && "t" in value && typeof value.t === "string";

/** A number as its format shows it; its plain text when SheetJS cannot format it so. */
function shownNumber(cell: WrittenCell): string | undefined {
  if (cell.t !== "n" || typeof cell.v !== "number") return undefined;
  try {
    return XLSX.SSF.format(typeof cell.z === "string" ? cell.z : "General", cell.v);
  } catch {
    return String(cell.v);
  }
}

// ODS has no #SPILL!: a dynamic-array formula whose spill is blocked is a one-cell array there, which shows its first
// value rather than a figure implicit intersection picks. The download writes #SPILL! as its text.
const isBlockedSpill = (cell: WrittenCell): boolean => cell.t === "s" && cell.v === "#SPILL!";

/** A worksheet's cells by `row,col`, and the blocks its array formulas answer into: one entered so (no `D`), a
 *  dynamic-array one that spills past its own cell, and one whose spill is blocked. */
function cellsOf(worksheet: XLSX.WorkSheet): Pick<TableSource, "cells" | "arrays"> {
  const cells = new Map<string, WrittenCell>();
  const arrays = new Map<string, CellBlock>();
  Object.entries(worksheet).forEach(([address, cell]: [string, unknown]) => {
    if (address.startsWith("!") || !isWrittenCell(cell)) return;
    const { r, c } = XLSX.utils.decode_cell(address);
    cells.set(`${r},${c}`, { ...cell, w: shownNumber(cell) });
    const range = "F" in cell && typeof cell.F === "string" ? blockOf(XLSX.utils.decode_range(cell.F)) : null;
    if (range === null || range.top !== r || range.left !== c) return;
    const dynamic = "D" in cell && cell.D === true;
    if (!dynamic || range.bottom > range.top || range.right > range.left || isBlockedSpill(cell)) arrays.set(`${r},${c}`, range);
  });
  return { cells, arrays };
}

/** Each sheet's table as the file writes it. */
function tableSources(sheets: SpreadsheetSheet[], workbook: XLSX.WorkBook): Omit<TableSource, "namesXml">[] {
  return workbook.SheetNames.map((name, index) => {
    const worksheet = workbook.Sheets[name] ?? {};
    const { layout } = readSheetLayout(sheets[index] ?? {});
    const hidden = (workbook.Workbook?.Sheets?.[index]?.Hidden ?? 0) > 0;
    return { name, ...cellsOf(worksheet), merges: (worksheet["!merges"] ?? []).map(blockOf), columns: layout.columns, rows: layout.rows, hidden };
  });
}

const writtenName = (name: XLSX.DefinedName): WrittenName => ({ name: name.Name, ref: name.Ref, ...(name.Sheet === undefined ? {} : { sheet: name.Sheet }) });

const namesOf = (workbook: XLSX.WorkBook): WrittenName[] => (workbook.Workbook?.Names ?? []).map(writtenName);

/** `sheets` as the bytes of an .ods file, and what the file could not carry as the workbook has it. */
export function odsFile(sheets: SpreadsheetSheet[], options: DownloadOptions): { bytes: Uint8Array; report: OdsReport } {
  const workbook = workbookForExcel(sheets, options);
  const { xml, report } = odsContentXml(tableSources(sheets, workbook), namesOf(workbook));
  return { bytes: odsPackage(xml), report };
}

/** Download `sheets` as an .ods file named after `title` (spreadsheet.ods without one). */
export function downloadOds(sheets: SpreadsheetSheet[], title: string | undefined, options: DownloadOptions): void {
  if (!sheets || sheets.length === 0) return;
  try {
    saveBytes(odsFile(sheets, options).bytes, `${fileStem(title)}.ods`, ODS_TYPE);
  } catch (error) {
    console.error("Failed to download ODS:", error);
    alert(`Failed to download ODS file: ${formatErrorMessage(error, "Unknown error")}`);
  }
}
