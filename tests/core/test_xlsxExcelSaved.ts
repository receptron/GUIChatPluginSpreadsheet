// Ground truth: workbooks Excel saved, opened and recalculated here, each formula answering the value Excel
// cached in the file (fixtures/xlsx, from IronCalc; see its NOTICE).

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import * as XLSX from "xlsx";
import { workbookImport } from "../../src/core/xlsxWorkbook.js";
import { withWorkbookMerges } from "../../src/core/mergedCells.js";
import { calculateSheet, normalizeData, type CellValue, type SheetData } from "../../src/engine/index.js";
import { isSpreadsheetErrorValue } from "../../src/engine/spreadsheet-errors.js";
import { parseSingleCellRef } from "../../src/engine/formulaRefs.js";
import { isRecord } from "../../src/engine/guards.js";
import { RELATIVE_TOLERANCE } from "../engine/closeness.js";
import { readBook } from "./xlsxBooks.js";

const FIXTURES = new URL("./fixtures/xlsx/", import.meta.url);

// Cells Excel answers differently, and why. A legacy array formula (Ctrl+Shift+Enter) over C2:C5 spreads its single
// answer over the range; here it is kept at C2 and answers C2 only, which G2's SUM(C2#) then reads.
const KNOWN_DIFFERENCES: Readonly<Record<string, readonly string[]>> = {
  "spill_operator.xlsx": ["Sheet1!C3", "Sheet1!C4", "Sheet1!C5", "Sheet1!G2"],
};

/** Whether the engine's answer is the value Excel cached for `cell`. */
function answersCached(cell: XLSX.CellObject, actual: CellValue | undefined): boolean {
  if (cell.t === "n") return typeof actual === "number" && Math.abs(actual - Number(cell.v)) <= RELATIVE_TOLERANCE * Math.max(1, Math.abs(Number(cell.v)));
  if (cell.t === "e") return isSpreadsheetErrorValue(actual) && actual.code === cell.w;
  if (cell.t === "s" && cell.v === "") return actual === "" || actual === null;
  return actual === cell.v;
}

/** Each formula cell of the file and each cell its array answer spilled into, with its sheet, address and cached value. */
function cachedFormulaCells(book: XLSX.WorkBook): { sheet: string; address: string; cell: XLSX.CellObject }[] {
  return book.SheetNames.flatMap((sheet) =>
    Object.entries(book.Sheets[sheet] ?? {}).flatMap(([address, cell]) =>
      !address.startsWith("!") && isRecord(cell) && (typeof cell["f"] === "string" || typeof cell["F"] === "string") ? [{ sheet, address, cell }] : [],
    ),
  );
}

/** The cells of `file` whose recalculated value differs from the one Excel cached, and how many were compared; the
 *  sheets are opened as a call opens them, merged cells applied. */
function differences(file: string | URL): { differing: string[]; compared: number } {
  const book = readBook(new Uint8Array(readFileSync(file)));
  const { sheets } = withWorkbookMerges(workbookImport(book).sheets);
  const engineSheets: SheetData[] = sheets.map((sheet) => ({ name: sheet.name, data: normalizeData(sheet.data) }));
  const values = new Map(engineSheets.map((sheet) => [sheet.name, calculateSheet(sheet, engineSheets, { skipFormatting: true }).data]));
  const isFormula = (sheet: string, address: string): boolean => {
    const at = parseSingleCellRef(address);
    const stored = at === null ? null : sheets.find((each) => each.name === sheet)?.data[at.row]?.[at.col];
    return stored === null || stored === undefined || (isRecord(stored) && typeof stored["v"] === "string" && stored["v"].startsWith("="));
  };
  const compared = cachedFormulaCells(book).filter(({ sheet, address }) => isFormula(sheet, address));
  const differing = compared.filter(({ sheet, address, cell }) => {
    const at = parseSingleCellRef(address);
    return at === null || !answersCached(cell, values.get(sheet)?.[at.row]?.[at.col]);
  });
  return { differing: differing.map(({ sheet, address }) => `${sheet}!${address}`), compared: compared.length };
}

describe("workbooks Excel saved, opened and recalculated", () => {
  [
    "arithmetic.xlsx",
    "spill_operator.xlsx",
    "defined_names.xlsx",
    "escape_strings.xlsx",
    "quotes.xlsx",
    "DATE.xlsx",
    "TEXTBEFORE_TEXTAFTER.xlsx",
    "XLOOKUP.xlsx",
    "simple_functions.xlsx",
  ].forEach((file) =>
    it(`${file}: every formula answers the value Excel saved`, () => {
      const { differing, compared } = differences(new URL(file, FIXTURES));
      assert.ok(compared > 0, file);
      assert.deepEqual(differing.toSorted(), (KNOWN_DIFFERENCES[file] ?? []).toSorted());
    }),
  );
});

// A wider sweep for a local copy of more Excel-saved workbooks (formulon's tests/oracle/external/ironcalc/fixtures):
// XLSX_GROUND_TRUTH_DIR=<dir> runs it and prints how many cached answers each file's recalculation differs from.
const sweepDirectory = process.env["XLSX_GROUND_TRUTH_DIR"];
describe("Excel-saved workbooks in XLSX_GROUND_TRUTH_DIR", { skip: sweepDirectory === undefined }, () => {
  it("prints each file's differing cells and the totals", () => {
    const files = readdirSync(sweepDirectory ?? ".", { recursive: true, encoding: "utf8" })
      .filter((name) => name.endsWith(".xlsx"))
      .toSorted();
    const results = files.map((name) => ({ name, ...differences(join(sweepDirectory ?? ".", name)) }));
    results
      .filter((result) => result.differing.length > 0)
      .forEach((result) => console.log(`${result.name}: ${result.differing.length} of ${result.compared} differ`));
    const total = (pick: (result: (typeof results)[number]) => number): number => results.reduce((sum, result) => sum + pick(result), 0);
    console.log(`files ${files.length}, cells compared ${total((result) => result.compared)}, differing ${total((result) => result.differing.length)}`);
  });
});
