// Round trip: a workbook downloaded with Download to Excel and opened again holds the same cells: each
// formula Excel can store, each explicit number format, and every calculated value.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import { samples } from "../../src/core/samples.js";
import { readSheets } from "../../src/core/sheetGuards.js";
import { blockText, withWorkbookMerges } from "../../src/core/mergedCells.js";
import { workbookImport } from "../../src/core/xlsxWorkbook.js";
import { workbookForExcel } from "../../src/vue/excelDownload.js";
import { excelStoredFormula } from "../../src/vue/xlsxFormula.js";
import { calculateSheet, normalizeData, type SheetData } from "../../src/engine/index.js";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.js";
import { isRecord } from "../../src/engine/guards.js";
import { isSpreadsheetErrorValue, NA_ERROR } from "../../src/engine/spreadsheet-errors.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";
import { expression } from "../engine/formulaGenerator.js";
import { pick, seededRandom, type Random } from "../engine/seededRandom.js";
import { readBook, xlsxBytes } from "./xlsxBooks.js";

/** `sheets` downloaded as an .xlsx file and opened again. */
function roundTrip(sheets: SpreadsheetSheet[]): SpreadsheetSheet[] {
  const written = XLSX.write(workbookForExcel(sheets, { customFunctions: NO_CUSTOM_FUNCTIONS, preferDDMMYYYY: false }), { type: "array", bookType: "xlsx" });
  return workbookImport(readBook(new Uint8Array(written))).sheets;
}

// The errors an .xlsx has a code for; the download writes any other (#SPILL!, #CALC!) as its text.
/** A cell left with only its format or style, as a covered cell of a merge is: the engine hands it back unread. */
const isFormatOnly = (value: unknown): boolean => isRecord(value) && !isSpreadsheetErrorValue(value) && value["v"] === undefined;
const FILE_ERRORS = new Set(["#NULL!", "#DIV/0!", "#VALUE!", "#REF!", "#NAME?", "#NUM!", "#N/A"]);
const comparable = (value: unknown): unknown => {
  if (value === "" || isFormatOnly(value)) return null;
  return isSpreadsheetErrorValue(value) && !FILE_ERRORS.has(value.code) ? value.code : value;
};

/** Every sheet's values, calculated without display formatting; a blank, "" and a format-only cell read alike, as do an error without a
 *  file code and its text. */
function calculatedValues(sheets: SpreadsheetSheet[]): unknown[][][] {
  const engineSheets: SheetData[] = sheets.map(({ name, data, arrayFormulas }) => ({
    name,
    data: normalizeData(data),
    ...(arrayFormulas ? { arrayFormulas } : {}),
  }));
  return engineSheets.map((sheet) => calculateSheet(sheet, engineSheets, { skipFormatting: true }).data.map((row) => row.map(comparable)));
}

const cellAt = (sheet: SpreadsheetSheet | undefined, row: number, col: number): unknown => sheet?.data[row]?.[col] ?? null;
const formulaOf = (cell: unknown): string | null => (isRecord(cell) && typeof cell["v"] === "string" && cell["v"].startsWith("=") ? cell["v"] : null);
const formatOf = (cell: unknown): unknown => (isRecord(cell) ? cell["f"] : undefined);

/** Values alike: equal, or both blank (an empty row may be cut short). */
function assertSameValues(actual: unknown[][], expected: unknown[][], label: string): void {
  const rows = Math.max(actual.length, expected.length);
  Array.from({ length: rows }, (_, row) => {
    const width = Math.max(actual[row]?.length ?? 0, expected[row]?.length ?? 0);
    return Array.from({ length: width }, (__, col) => assert.deepEqual(actual[row]?.[col] ?? null, expected[row]?.[col] ?? null, `${label} ${row},${col}`));
  });
}

/** Checks that `sheets` come back with their storable formulas, calculated values, and the explicit formats of their
 *  number cells (the download writes a format only on a number, as Excel keeps one; a format-only cell a spill
 *  answers into holds none). */
function assertRoundTrips(sheets: SpreadsheetSheet[], label: string): void {
  const opened = roundTrip(sheets);
  const [before, after] = [calculatedValues(sheets), calculatedValues(opened)];
  assert.deepEqual(
    opened.map((sheet) => sheet.name),
    sheets.map((sheet) => sheet.name),
    label,
  );
  sheets.forEach((sheet, index) =>
    sheet.data.forEach((row, r) =>
      row.forEach((cell, c) => {
        const where = `${label} ${sheet.name}!${r},${c}`;
        const stored = formulaOf(cell);
        const kept = stored === null ? null : excelStoredFormula(stored);
        if (kept !== null) assert.equal(excelStoredFormula(formulaOf(cellAt(opened[index], r, c)) ?? ""), kept, where);
        const isNumber = typeof before[index]?.[r]?.[c] === "number" && !isFormatOnly(cell);
        if (isNumber && typeof formatOf(cell) === "string" && formatOf(cell) !== "") assert.equal(formatOf(cellAt(opened[index], r, c)), formatOf(cell), where);
      }),
    ),
  );
  before.forEach((values, index) => assertSameValues(after[index] ?? [], values, `${label} ${sheets[index]?.name}`));
}

describe("round trip: Download to Excel, then open the file", () => {
  it("brings every sample workbook back with the same cells", () => {
    samples.forEach((sample) => {
      const sheets = readSheets(isRecord(sample.args) ? sample.args["sheets"] : null);
      assert.ok(sheets, sample.name);
      assertRoundTrips(sheets, sample.name);
    });
  });

  it("writes the @ of an opened legacy formula back, so the file opens again as the same formula and answer", () => {
    const legacy = xlsxBytes([
      [
        "S",
        {
          A1: { t: "n", v: 1 },
          A2: { t: "n", v: 2 },
          B2: { t: "n", v: 2, f: "A1:A3*2" },
          C2: { t: "n", v: 2, f: "ROW(A2:A3)" },
          A3: { t: "n", v: 3 },
          "!ref": "A1:C3",
        },
      ],
    ]);
    const opened = workbookImport(readBook(legacy)).sheets;
    assert.deepEqual([formulaOf(cellAt(opened[0], 1, 1)), formulaOf(cellAt(opened[0], 1, 2))], ["=@A1:A3*2", "=@ROW(A2:A3)"]);
    assertRoundTrips(opened, "legacy");
    assert.deepEqual(calculatedValues(opened)[0]?.[1], [2, 4, 2]);
  });

  it("writes an opened Ctrl+Shift+Enter array formula back over its range, so it opens again as the same array", () => {
    const cse = xlsxBytes([
      [
        "S",
        {
          A1: { t: "n", v: 1 },
          A2: { t: "n", v: 2 },
          C1: { t: "n", v: 2, f: "A1:A2*2", F: "C1:C3" },
          C2: { t: "n", v: 4 },
          C3: { t: "e", v: 42 },
          D1: { t: "n", v: 7, f: "7", F: "D1:E1" },
          E1: { t: "n", v: 7 },
          "!ref": "A1:E3",
        },
      ],
    ]);
    const opened = workbookImport(readBook(cse)).sheets;
    assert.deepEqual(opened[0]?.arrayFormulas?.toSorted(), ["C1:C3", "D1:E1"]);
    assert.deepEqual(
      calculatedValues(opened)[0]?.map((row) => row.slice(2, 5)),
      [[2, 7, 7], [4], [NA_ERROR]],
    );
    assert.deepEqual(roundTrip(opened)[0]?.arrayFormulas?.toSorted(), ["C1:C3", "D1:E1"]);
    assertRoundTrips(opened, "array formulas");
  });

  // Excel cannot hold an array formula over a range another value or table covers, so the formula goes as a
  // dynamic-array one with its cells kept; it is no longer an array formula there.
  it("writes an array formula blocked by a value or by another table as a dynamic-array formula", () => {
    const byValue: SpreadsheetSheet[] = [{ name: "S", data: [[{ v: "=5" }], [{ v: "typed" }]], arrayFormulas: ["A1:A2"] }];
    const byTable: SpreadsheetSheet[] = [{ name: "S", data: [[null, { v: "=SEQUENCE(2)" }], [{ v: "=1" }]], arrayFormulas: ["A2:B3"] }];
    const [openedByValue, openedByTable] = [roundTrip(byValue), roundTrip(byTable)];
    [openedByValue, openedByTable].forEach((opened, index) => assert.equal(opened[0]?.arrayFormulas, undefined, `workbook ${index}`));
    assert.deepEqual([formulaOf(cellAt(openedByValue[0], 0, 0)), cellAt(openedByValue[0], 1, 0)], ["=5", { v: "typed" }]);
    assert.deepEqual([formulaOf(cellAt(openedByTable[0], 0, 1)), formulaOf(cellAt(openedByTable[0], 1, 0))], ["=SEQUENCE(2)", "=1"]);
  });

  it("brings generated workbooks back with the same cells", () => {
    const SEED = 1081;
    const WORKBOOKS = 30;
    const random = seededRandom(SEED);
    Array.from({ length: WORKBOOKS }, (_, index) => assertRoundTrips(generatedWorkbook(random), `seed ${SEED} workbook ${index}`));
  });

  it("brings generated merged cells back as they were, with no covered value to drop", () => {
    const SEED = 1197;
    const WORKBOOKS = 40;
    const random = seededRandom(SEED);
    Array.from({ length: WORKBOOKS }, (_, index) => {
      const label = `seed ${SEED} workbook ${index}`;
      const { sheets } = withWorkbookMerges(generatedWorkbook(random).map((sheet) => Object.assign(sheet, { merges: generatedMerges(random) })));
      const opened = withWorkbookMerges(roundTrip(sheets));
      assert.deepEqual(
        opened.sheets.map((sheet) => sheet.merges ?? []),
        sheets.map((sheet) => sheet.merges ?? []),
        label,
      );
      assert.deepEqual(opened.reports, [], label);
      assertRoundTrips(sheets, label);
    });
  });
});

const TEXTS = ["Region", "007", "1,200", "2025-01-15", "TRUE", 'a"b', "=not a formula", " ", "東京"];
const FORMATS = ["", "", "#,##0", "0.00%", "yyyy-mm-dd", "$#,##0.00"];
const ROWS = 6;
const COLUMNS = 6;

const MAX_TRIES = 50;

/** A generated formula Excel can store, so the download keeps it as a formula rather than its value: a value in a
 *  loop of formulas would change what the loop calculates. */
function storableFormula(random: Random): string {
  const tries = Array.from({ length: MAX_TRIES }, () => `=${expression(random)}`);
  return tries.find((formula) => excelStoredFormula(formula) !== null) ?? "=1";
}

/** One generated cell: a number, a logical, a text that reads as something else unless kept as text, or a formula. */
const generatedCell = (random: Random): SpreadsheetSheet["data"][number][number] =>
  pick(random, [
    () => ({ v: Math.round(random() * 1e6) / 100, f: pick(random, FORMATS) }),
    () => ({ v: random() < 0.5 }),
    () => ({ v: `="${pick(random, TEXTS).replaceAll('"', '""')}"` }),
    () => ({ v: storableFormula(random), f: pick(random, FORMATS) }),
    () => null,
  ])();

/** A workbook of the three sheets the formula generator refers to. */
function generatedWorkbook(random: Random): SpreadsheetSheet[] {
  const data = (): SpreadsheetSheet["data"] => Array.from({ length: ROWS }, () => Array.from({ length: COLUMNS }, () => generatedCell(random)));
  return ["Sheet1", "Sheet2", "My Sheet"].map((name) => ({ name, data: data() }));
}

// Merges may reach past the generated cells, as a merge over empty cells does in Excel.
const MERGE_REACH = 9;
const MAX_MERGES = 4;

/** Up to a few generated blocks of more than one cell, some overlapping, which the sheet's merge rule then sorts out. */
function generatedMerges(random: Random): string[] {
  const at = (): number => Math.floor(random() * MERGE_REACH);
  const blocks = Array.from({ length: Math.floor(random() * (MAX_MERGES + 1)) }, () => {
    const [rows, cols] = [
      [at(), at()],
      [at(), at()],
    ];
    return { top: Math.min(...rows), bottom: Math.max(...rows), left: Math.min(...cols), right: Math.max(...cols) };
  });
  return blocks.filter((block) => block.top !== block.bottom || block.left !== block.right).map(blockText);
}
