// What a file round trip (download, then open again) compares: each sheet's calculated values, read so that what a
// file cannot tell apart compares alike, and the cells a sheet stores.

import assert from "node:assert/strict";
import { calculateSheet, type SheetData } from "agentcalc/internal/index";
import { isRecord } from "agentcalc/internal/guards";
import { isSpreadsheetErrorValue } from "agentcalc/internal/spreadsheet-errors";
import { toEngineSheet } from "../../src/core/engineSheets.js";
import { samples } from "../../src/core/samples.js";
import { readSheets } from "../../src/core/sheetGuards.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";

/** A cell left with only its format or style, as a covered cell of a merge is: the engine hands it back unread. */
export const isFormatOnly = (value: unknown): boolean => isRecord(value) && !isSpreadsheetErrorValue(value) && value["v"] === undefined;

// The errors a file has a code for; the download writes any other (#SPILL!, #CALC!) as its text.
const FILE_ERRORS = new Set(["#NULL!", "#DIV/0!", "#VALUE!", "#REF!", "#NAME?", "#NUM!", "#N/A"]);
export const comparable = (value: unknown): unknown => {
  if (value === "" || isFormatOnly(value)) return null;
  return isSpreadsheetErrorValue(value) && !FILE_ERRORS.has(value.code) ? value.code : value;
};

/** Every sheet's values, calculated without display formatting; a blank, "" and a format-only cell read alike, as do an error without a
 *  file code and its text. */
export function calculatedValues(sheets: SpreadsheetSheet[]): unknown[][][] {
  const engineSheets: SheetData[] = sheets.map(toEngineSheet);
  return engineSheets.map((sheet) => calculateSheet(sheet, engineSheets, { skipFormatting: true }).data.map((row) => row.map(comparable)));
}

export const cellAt = (sheet: SpreadsheetSheet | undefined, row: number, col: number): unknown => sheet?.data[row]?.[col] ?? null;
export const formulaOf = (cell: unknown): string | null => (isRecord(cell) && typeof cell["v"] === "string" && cell["v"].startsWith("=") ? cell["v"] : null);

/** Values alike: equal, or both blank (an empty row may be cut short). */
export function assertSameValues(actual: unknown[][], expected: unknown[][], label: string): void {
  const rows = Math.max(actual.length, expected.length);
  Array.from({ length: rows }, (_, row) => {
    const width = Math.max(actual[row]?.length ?? 0, expected[row]?.length ?? 0);
    return Array.from({ length: width }, (__, col) => assert.deepEqual(actual[row]?.[col] ?? null, expected[row]?.[col] ?? null, `${label} ${row},${col}`));
  });
}

/** Runs `check` on each sample workbook, labelled with its name. */
export function eachSampleWorkbook(check: (sheets: SpreadsheetSheet[], label: string) => void): void {
  samples.forEach((sample) => {
    const sheets = readSheets(isRecord(sample.args) ? sample.args["sheets"] : null);
    assert.ok(sheets, sample.name);
    check(sheets, sample.name);
  });
}
