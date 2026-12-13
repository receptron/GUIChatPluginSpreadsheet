// Ground truth: the plugin's own .ods import (#1244). A workbook downloaded as .ods and opened again must come back
// with the same formulas, calculated values, number formats (shown alike; a format ODS has no style for here comes
// back as General), array formulas, hidden sheets and names. The differences are the import's own reading of any .ods
// file: OpenFormula writes TRUE and FALSE as TRUE() and FALSE(), and a 3-D reference to one cell as a range of it
// (`First:Last!A1:A1`); a dynamic-array formula that spills, or that implicit intersection would change, is an array
// formula there, as LibreOffice writes them; and the import keeps no column or row layout. So the values compared are
// those of the workbook without its layout (SUBTOTAL(109, …) counts hidden rows once they are not hidden) and with the
// array formulas the file declares, each checked to be the workbook's own, a spill's area, or one formula cell. ODS
// cannot say #SPILL!: a formula whose spill is blocked must be a one-cell array formula, which shows its first value.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import { samples } from "../../src/core/samples.js";
import { readSheets } from "../../src/core/sheetGuards.js";
import { checkedOdsTables, openedOds } from "../../src/core/odsImport.js";
import { zipParts } from "../../src/core/zipParts.js";
import { workbookImport } from "../../src/core/xlsxWorkbook.js";
import { toEngineSheet } from "../../src/core/engineSheets.js";
import { odsNumberStyle } from "../../src/core/odsNumberStyle.js";
import { odsFile } from "../../src/vue/odsDownload.js";
import { excelStoredFormula } from "../../src/vue/xlsxFormula.js";
import { calculateSheet, type SheetData } from "agentcalc/internal/index";
import { NO_CUSTOM_FUNCTIONS } from "agentcalc/internal/customFunctions";
import { isRecord } from "agentcalc/internal/guards";
import { isSpreadsheetErrorValue } from "agentcalc/internal/spreadsheet-errors";
import type { SpreadsheetSheet } from "../../src/core/types.js";
import { seededRandom } from "./seededRandom.js";
import { readBook } from "./xlsxBooks.js";
import { generatedWorkbook, handMadeWorkbook } from "./odsWorkbooks.js";

const OPTIONS = { customFunctions: NO_CUSTOM_FUNCTIONS, preferDDMMYYYY: false };

/** `sheets` downloaded as an .ods file and opened again. */
function roundTrip(sheets: SpreadsheetSheet[]): SpreadsheetSheet[] {
  const bytes = odsFile(sheets, OPTIONS).bytes;
  const parts = zipParts(XLSX.CFB.read(bytes, { type: "array" }));
  return workbookImport(openedOds(readBook(bytes), parts, checkedOdsTables(parts)).workbook).sheets;
}

const isFormatOnly = (value: unknown): boolean => isRecord(value) && !isSpreadsheetErrorValue(value) && value["v"] === undefined;
const FILE_ERRORS = new Set(["#NULL!", "#DIV/0!", "#VALUE!", "#REF!", "#NAME?", "#NUM!", "#N/A"]);
const comparable = (value: unknown): unknown => {
  if (value === "" || isFormatOnly(value)) return null;
  return isSpreadsheetErrorValue(value) && !FILE_ERRORS.has(value.code) ? value.code : value;
};

function calculatedValues(sheets: SpreadsheetSheet[]): unknown[][][] {
  const engineSheets: SheetData[] = sheets.map(toEngineSheet);
  return engineSheets.map((sheet) => calculateSheet(sheet, engineSheets, { skipFormatting: true }).data.map((row) => row.map(comparable)));
}

const cellAt = (sheet: SpreadsheetSheet | undefined, row: number, col: number): unknown => sheet?.data[row]?.[col] ?? null;
const formulaOf = (cell: unknown): string | null => (isRecord(cell) && typeof cell["v"] === "string" && cell["v"].startsWith("=") ? cell["v"] : null);
const formatOf = (cell: unknown): string => (isRecord(cell) && typeof cell["f"] === "string" ? cell["f"] : "");

// `Sheet!A1:Sheet!B2` is `Sheet!A1:B2`, and `First:Last!A1:A1` is `First:Last!A1`: ODS writes both in the shorter form.
const SAME_SHEET_RANGE = /('(?:[^']|'')+'!|\b[A-Za-z_][\w.]*!)(\$?[A-Z]+\$?\d+):\1/g;
const ONE_CELL_RANGE = /(!\$?[A-Z]+\$?\d+):(\$?[A-Z]+\$?\d+)\b/g;

/** A formula as Excel stores it, with OpenFormula's TRUE() and FALSE() read as the constants they are, and the two
 *  ranges above in their shorter form. */
const storedForm = (formula: string): string | null => {
  const stored = excelStoredFormula(formula.replace(/\b(TRUE|FALSE)\(\)/g, "$1"));
  return stored === null
    ? null
    : stored.replace(SAME_SHEET_RANGE, "$1$2:").replace(ONE_CELL_RANGE, (whole, first: string, last: string) => (first.slice(1) === last ? first : whole));
};

function assertSameValues(actual: unknown[][], expected: unknown[][], label: string): void {
  const rows = Math.max(actual.length, expected.length);
  Array.from({ length: rows }, (_, row) => {
    const width = Math.max(actual[row]?.length ?? 0, expected[row]?.length ?? 0);
    return Array.from({ length: width }, (__, col) => assert.deepEqual(actual[row]?.[col] ?? null, expected[row]?.[col] ?? null, `${label} ${row},${col}`));
  });
}

/** A number as `format` shows it; an empty format is General. */
const shown = (format: string, value: number): string => XLSX.SSF.format(format === "" ? "General" : format, value);

/** Checks the formula a cell comes back with, and the format of a number cell (the download writes a format only on a
 *  number, as Excel keeps one; a format-only cell a spill answers into holds none). */
function assertSameCell(original: unknown, opened: unknown, value: unknown, where: string): void {
  const stored = formulaOf(original);
  const kept = stored === null ? null : excelStoredFormula(stored);
  if (kept !== null) assert.equal(storedForm(formulaOf(opened) ?? ""), storedForm(stored ?? ""), where);
  const format = formatOf(original);
  if (typeof value !== "number" || isFormatOnly(original) || format === "") return;
  const expected = odsNumberStyle(format) === null ? "General" : format;
  assert.equal(shown(formatOf(opened), value), shown(expected, value), `${where} format ${format}`);
}

type SheetName = NonNullable<SpreadsheetSheet["names"]>[number];

const withLeadingEquals = (name: SheetName): SheetName => ({ ...name, refersTo: name.refersTo.replace(/^=?/, "=") });

const namesOf = (sheets: readonly SpreadsheetSheet[]): unknown[] =>
  sheets.flatMap((sheet) => (sheet.names ?? []).map(withLeadingEquals)).toSorted((a, b) => a.name.localeCompare(b.name));

const rangeText = (top: number, left: number, bottom: number, right: number): string =>
  `${XLSX.utils.encode_cell({ r: top, c: left })}:${XLSX.utils.encode_cell({ r: bottom, c: right })}`;

/** The array ranges ODS may write for a sheet: its array formulas, each spill's area, and any one formula cell (a
 *  blocked spill, and a dynamic-array formula implicit intersection would change); and the blocked spills, which it must. */
function arrayRanges(sheet: SheetData, sheets: SheetData[], declared: readonly string[]): { allowed: Set<string>; required: string[] } {
  const { data, spills } = calculateSheet(sheet, sheets, { skipFormatting: true });
  const anchors = new Set((spills ?? []).map(({ anchor }) => `${anchor.row},${anchor.col}`));
  const spilled = (spills ?? []).map(({ area }) => rangeText(area.top, area.left, area.bottom, area.right));
  const formulas = sheet.data.flatMap((row, r) =>
    row.flatMap((cell, c) => (formulaOf(cell) === null ? [] : [{ r, c, blocked: comparable(data[r]?.[c]) === "#SPILL!" && !anchors.has(`${r},${c}`) }])),
  );
  const required = formulas.filter(({ blocked }) => blocked).map(({ r, c }) => rangeText(r, c, r, c));
  return { allowed: new Set([...declared, ...spilled, ...formulas.map(({ r, c }) => rangeText(r, c, r, c))]), required };
}

const withArrayFormulas = (sheet: SpreadsheetSheet, ranges: readonly string[]): SpreadsheetSheet => ({ ...sheet, arrayFormulas: [...ranges] });

/** `sheets` as the file holds them: without their column and row layout, which the import keeps none of, and with the
 *  array formulas the file declares, after checking each is one ODS may write and that every blocked spill is one. */
function asOpened(sheets: readonly SpreadsheetSheet[], opened: readonly SpreadsheetSheet[], label: string): SpreadsheetSheet[] {
  const laidOut = sheets.map(({ columns: _columns, rows: _rows, ...sheet }) => sheet);
  const engineSheets = laidOut.map(toEngineSheet);
  return laidOut.map((sheet, index) => {
    const declared = opened[index]?.arrayFormulas ?? [];
    const { allowed, required } = arrayRanges(engineSheets[index] ?? { data: [] }, engineSheets, sheet.arrayFormulas ?? []);
    declared.forEach((range) => assert.ok(allowed.has(range), `${label} ${sheet.name}: array ${range} is no formula's`));
    required.forEach((range) => assert.ok(declared.includes(range), `${label} ${sheet.name}: blocked spill ${range} is no array`));
    return withArrayFormulas(sheet, declared);
  });
}

function assertRoundTrips(sheets: SpreadsheetSheet[], label: string): void {
  const opened = roundTrip(sheets);
  const [shownValues, before, after] = [calculatedValues(sheets), calculatedValues(asOpened(sheets, opened, label)), calculatedValues(opened)];
  assert.deepEqual(
    opened.map((sheet) => [sheet.name, sheet.hidden === true]),
    sheets.map((sheet) => [sheet.name, sheet.hidden === true]),
    label,
  );
  assert.deepEqual(namesOf(opened), namesOf(sheets), `${label} names`);
  sheets.forEach((sheet, index) => {
    (sheet.arrayFormulas ?? []).forEach((range) => assert.ok(opened[index]?.arrayFormulas?.includes(range), `${label} ${sheet.name} array ${range}`));
    sheet.data.forEach((row, r) =>
      row.forEach((cell, c) => assertSameCell(cell, cellAt(opened[index], r, c), shownValues[index]?.[r]?.[c], `${label} ${sheet.name}!${r},${c}`)),
    );
  });
  before.forEach((values, index) => assertSameValues(after[index] ?? [], values, `${label} ${sheets[index]?.name}`));
}

describe("round trip: download as .ods, then open the file", () => {
  it("brings the hand-made workbook back with the same cells, names and hidden sheet", () => {
    assertRoundTrips(handMadeWorkbook(), "hand-made");
  });

  it("brings every sample workbook back with the same cells", () => {
    samples.forEach((sample) => {
      const sheets = readSheets(isRecord(sample.args) ? sample.args["sheets"] : null);
      assert.ok(sheets, sample.name);
      assertRoundTrips(sheets, sample.name);
    });
  });

  const seed = Number(process.env["ODS_ROUND_TRIP_SEED"] ?? Date.now() % 1_000_000);
  const WORKBOOKS = 30;
  const random = seededRandom(seed);
  it(`brings generated workbooks back with the same cells (seed ${seed})`, () => {
    Array.from({ length: WORKBOOKS }, (_, index) => assertRoundTrips(generatedWorkbook(random), `seed ${seed} workbook ${index}`));
  });

  it("writes a formula whose spill is blocked as a one-cell array formula, which opens showing its first value", () => {
    const sheets: SpreadsheetSheet[] = [{ name: "S", data: [[{ v: "=SEQUENCE(2)" }], [{ v: "blocks" }]] }];
    assert.equal(calculatedValues(sheets)[0]?.[0]?.[0], "#SPILL!");
    const opened = roundTrip(sheets);
    assert.deepEqual(opened[0]?.arrayFormulas, ["A1:A1"]);
    assert.deepEqual(
      calculatedValues(opened)[0]?.map((row) => row[0]),
      [1, "blocks"],
    );
  });
});
