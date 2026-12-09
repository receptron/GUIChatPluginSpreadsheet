// Ground truth: workbooks Excel saved, opened and recalculated here, each formula answering the value Excel
// cached in the file (fixtures/xlsx, from IronCalc; see its NOTICE). A file opens with its filters read back as each
// sheet's active filter view, and calculates with the rows each one hides, as a call that opens it does.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import * as XLSX from "xlsx";
import { importedWithTables } from "../../src/core/xlsxTableImport.js";
import { withWorkbookMerges } from "../../src/core/mergedCells.js";
import { withImportedAutoFilters } from "../../src/core/xlsxAutoFilterImport.js";
import { filteredEngineSheetsOf } from "../../src/core/filteredEngineSheets.js";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.js";
import { calculateSheet, type CellValue } from "../../src/engine/index.js";
import { isSpreadsheetErrorValue } from "../../src/engine/spreadsheet-errors.js";
import { parseSingleCellRef } from "../../src/engine/formulaRefs.js";
import { isRecord } from "../../src/engine/guards.js";
import { RELATIVE_TOLERANCE } from "../engine/closeness.js";
import { readBook } from "./xlsxBooks.js";

const FIXTURES = new URL("./fixtures/xlsx/", import.meta.url);

// Cells Excel answers differently, by file. tables.xlsx: SUBTOTAL(9, ...) over Table4, whose custom filter (`> 20`) now
// opens as the sheet's view. Row 6 holds 45, which meets it, yet the file hides it: Excel counts it as filtered, a
// hidden row inside a filtered range, where here it stays hidden by hand and SUBTOTAL 1-11 counts it.
const KNOWN_DIFFERENCES: Readonly<Record<string, readonly string[]>> = {
  "tables.xlsx": ["filters!B8", "filters!B10"],
};

/** Whether the engine's answer is the value Excel cached for `cell`. */
function answersCached(cell: Record<string, unknown>, actual: CellValue | undefined): boolean {
  if (cell["t"] === "n")
    return typeof actual === "number" && Math.abs(actual - Number(cell["v"])) <= RELATIVE_TOLERANCE * Math.max(1, Math.abs(Number(cell["v"])));
  if (cell["t"] === "e") return isSpreadsheetErrorValue(actual) && actual.code === cell["w"];
  if (cell["t"] === "s" && cell["v"] === "") return actual === "" || actual === null;
  return actual === cell["v"];
}

/** A part's text, from the parts SheetJS kept (`bookFiles`). */
function partTextOf(book: XLSX.WorkBook): (part: string) => string {
  const files = Reflect.get(book, "files");
  return (part) => {
    const content = isRecord(files) && isRecord(files[part]) ? files[part]["content"] : undefined;
    return content instanceof Uint8Array ? new TextDecoder().decode(content) : "";
  };
}

/** Each formula cell of the file and each cell its array answer spilled into, with its sheet, address and cached value. */
function cachedFormulaCells(book: XLSX.WorkBook): { sheet: string; address: string; cell: Record<string, unknown> }[] {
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
  const partText = partTextOf(book);
  const filtered = withImportedAutoFilters(importedWithTables(book, partText).sheets, partText);
  const { sheets } = withWorkbookMerges(filtered.sheets);
  const engineSheets = filteredEngineSheetsOf(sheets, NO_CUSTOM_FUNCTIONS);
  const values = new Map(engineSheets.map((sheet) => [sheet.name, calculateSheet(sheet, engineSheets, { skipFormatting: true }).data]));
  const isFormula = (sheet: string, address: string): boolean => {
    const at = parseSingleCellRef(address);
    const stored: unknown = at === null ? null : sheets.find((each) => each.name === sheet)?.data[at.row]?.[at.col];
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
    "tables.xlsx",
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
