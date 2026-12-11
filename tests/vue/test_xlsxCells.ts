import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import "../../src/engine/functions/index.js";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.js";
import { DIV_ZERO_ERROR, NA_ERROR, SpreadsheetError, type SpreadsheetErrorCode } from "../../src/engine/spreadsheet-errors.js";
import { typedValue, xlsxCells, type SheetForExport } from "../../src/vue/xlsxCells.js";
import { numberFormatOf } from "../../src/core/cellNumberFormat.js";
import { workbookForExcel } from "../../src/vue/excelDownload.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";
import { readSheets } from "../../src/core/sheetGuards.js";

const sheetOf = (overrides: Partial<SheetForExport>): SheetForExport => ({
  stored: [],
  values: [],
  shown: [],
  spills: [],
  preferDDMMYYYY: false,
  ...overrides,
});

describe("typedValue", () => {
  it("types numbers, TRUE/FALSE, text and Excel's errors", () => {
    assert.deepEqual(typedValue(1.5), { t: "n", v: 1.5 });
    assert.deepEqual(typedValue(false), { t: "b", v: false });
    assert.deepEqual(typedValue("007"), { t: "s", v: "007" });
    assert.deepEqual(typedValue(DIV_ZERO_ERROR), { t: "e", v: 7 });
    assert.deepEqual(typedValue(NA_ERROR), { t: "e", v: 42 });
  });

  it("writes each error an .xlsx stores as its code (MS-XLS BErr)", () => {
    const codes: [SpreadsheetErrorCode, number][] = [
      ["#NULL!", 0],
      ["#DIV/0!", 7],
      ["#VALUE!", 15],
      ["#REF!", 23],
      ["#NAME?", 29],
      ["#NUM!", 36],
      ["#N/A", 42],
    ];
    codes.forEach(([text, code]) => assert.deepEqual(typedValue(new SpreadsheetError(text)), { t: "e", v: code }, text));
  });

  it("writes an error Excel's file cannot hold as its text", () => {
    const unstorable: SpreadsheetErrorCode[] = ["#SPILL!", "#CALC!", "#ERROR!"];
    unstorable.forEach((text) => assert.deepEqual(typedValue(new SpreadsheetError(text)), { t: "s", v: text }, text));
  });

  it("leaves blanks, empty text and non-finite numbers out, and cuts text at Excel's limit", () => {
    [null, undefined, "", Number.NaN, Number.POSITIVE_INFINITY].forEach((value) => assert.equal(typedValue(value ?? null), null));
    assert.equal(typedValue("x".repeat(40000))?.v, "x".repeat(32767));
    assert.equal(typedValue("😀".repeat(20000))?.v, "😀".repeat(16383));
    assert.equal(typedValue("x" + "😀".repeat(20000))?.v, "x" + "😀".repeat(16383));
  });
});

describe("numberFormatOf", () => {
  const base = { stored: { v: 1 }, value: 1, shown: 1, formula: null, preferDDMMYYYY: false };
  it("keeps a cell's own format, for numbers only", () => {
    assert.equal(numberFormatOf({ ...base, stored: { v: 0.5, f: "0.00%" }, value: 0.5, shown: "50.00%" }), "0.00%");
    assert.equal(numberFormatOf({ ...base, stored: { v: "a", f: "0.00%" }, value: "a", shown: "a" }), undefined);
    assert.equal(numberFormatOf(base), undefined);
  });

  it("gives a number written as text the format that shows it as written (#1184)", () => {
    assert.equal(numberFormatOf({ ...base, stored: "1,200", value: 1200, shown: "1,200" }), "#,##0");
    assert.equal(numberFormatOf({ ...base, stored: { v: "25%" }, value: 0.25, shown: "25%" }), "0%");
    assert.equal(numberFormatOf({ ...base, stored: "15", value: 15, shown: 15 }), undefined);
    assert.equal(numberFormatOf({ ...base, stored: "1e3", value: 1000, shown: "1e3" }), undefined);
  });

  it("gives a date written as text a date format", () => {
    assert.equal(numberFormatOf({ ...base, stored: "2025-01-03", value: 45660, shown: "2025-01-03" }), "yyyy-mm-dd");
    assert.equal(numberFormatOf({ ...base, stored: "x", value: 0.4375, shown: "x" }), "h:mm:ss");
    assert.equal(numberFormatOf({ ...base, stored: "x", value: 45660.5, shown: "x" }), "yyyy-mm-dd h:mm:ss");
  });

  it("gives a formula the format its call carries, else the card's date format", () => {
    assert.equal(numberFormatOf({ ...base, stored: { v: "=DATE(2024,1,2)" }, value: 45293, shown: "01/02/2024", formula: "=DATE(2024,1,2)" }), "MM/DD/YYYY");
    const dayFirst = numberFormatOf({ ...base, value: 45293, shown: "02/01/2024", formula: "=DATE(2024,1,2)", preferDDMMYYYY: true });
    assert.equal(dayFirst, "DD/MM/YYYY");
  });
});

describe("xlsxCells", () => {
  it("keeps a spilled table's formula on its anchor over the whole range, its values in the rest", () => {
    const sheet = sheetOf({
      stored: [[{ v: "=SEQUENCE(2,2)" }]],
      values: [
        [1, 2],
        [3, 4],
      ],
      shown: [
        [1, 2],
        [3, 4],
      ],
      spills: [{ anchor: { row: 0, col: 0 }, area: { top: 0, left: 0, bottom: 1, right: 1 } }],
    });
    const { cells, range } = xlsxCells(sheet);
    assert.equal(range, "A1:B2");
    assert.deepEqual(cells["A1"], { t: "n", v: 1, f: "_xlfn.SEQUENCE(2,2)", F: "A1:B2", D: true });
    assert.deepEqual(cells["B2"], { t: "n", v: 4 });
  });

  it("gives a spilled cell its anchor's format where it has none of its own", () => {
    const sheet = sheetOf({
      stored: [[{ v: "=HSTACK(0.1,0.2,0.3)", f: "0.00%" }, null, { f: "0.0" }]],
      values: [[0.1, 0.2, 0.3]],
      shown: [["10.00%", "20.00%", "0.3"]],
      spills: [{ anchor: { row: 0, col: 0 }, area: { top: 0, left: 0, bottom: 0, right: 2 } }],
    });
    const { cells } = xlsxCells(sheet);
    assert.deepEqual([cells["A1"]?.z, cells["B1"]?.z, cells["C1"]?.z], ["0.00%", "0.00%", "0.0"]);
  });

  it("spans the whole spill of a kept formula, blank cells at its end included", () => {
    const sheet = sheetOf({
      stored: [[{ v: '=HSTACK(1,"","")' }]],
      values: [[1, "", ""]],
      shown: [[1, "", ""]],
      spills: [{ anchor: { row: 0, col: 0 }, area: { top: 0, left: 0, bottom: 0, right: 2 } }],
    });
    const { cells, range } = xlsxCells(sheet);
    assert.equal(range, "A1:C1");
    assert.equal(cells["A1"]?.F, "A1:C1");
  });

  it("writes an array formula (Ctrl+Shift+Enter) on its top-left cell over its whole range, without the dynamic-array flag", () => {
    const sheet = sheetOf({
      stored: [
        [{ v: "=123" }, { v: "=1" }],
        [null, { v: "=2" }],
      ],
      values: [
        [123, 1],
        [123, 2],
      ],
      shown: [
        [123, 1],
        [123, 2],
      ],
      spills: [{ anchor: { row: 0, col: 0 }, area: { top: 0, left: 0, bottom: 1, right: 0 } }],
      arrayFormulas: ["A1:A2", "B1"],
    });
    const { cells } = xlsxCells(sheet);
    assert.deepEqual(cells["A1"], { t: "n", v: 123, f: "123", F: "A1:A2" });
    assert.deepEqual(cells["A2"], { t: "n", v: 123 });
    assert.deepEqual(cells["B1"], { t: "n", v: 1, f: "1", F: "B1" });
    assert.deepEqual(cells["B2"], { t: "n", v: 2, f: "2", F: "B2", D: true });
  });

  it("writes a formula Excel lacks as its value, a blank answer as nothing", () => {
    const sheet = sheetOf({ stored: [[{ v: '=SPLIT("a,b",",")' }, null, { v: "=SPARKLINE(A1:B1)" }]], values: [["a", "b", ""]], shown: [["a", "b", ""]] });
    const { cells } = xlsxCells(sheet);
    assert.deepEqual(cells, { A1: { t: "s", v: "a" }, B1: { t: "s", v: "b" } });
  });

  it("keeps a formula answering empty text as a formula", () => {
    const { cells } = xlsxCells(sheetOf({ stored: [[{ v: '=""' }]], values: [[""]], shown: [[""]] }));
    assert.deepEqual(cells["A1"], { t: "s", v: "", f: '""', F: "A1", D: true });
  });

  it("answers no range for an empty or malformed sheet", () => {
    assert.deepEqual(xlsxCells(sheetOf({})), { cells: {}, range: null });
    assert.deepEqual(xlsxCells(sheetOf({ stored: [[null, { f: "0%" }]], values: [[null, null]] })), { cells: {}, range: null });
    assert.doesNotThrow(() => xlsxCells(sheetOf({ stored: [[{ v: { nested: 1 } }, 7]], values: [[null]] })));
  });
});

/** Every cell SheetJS's reader finds in `sheets` downloaded, as type, value, formula and format (none for General). */
function readBack(sheets: SpreadsheetSheet[]): Record<string, Record<string, unknown>> {
  const written: unknown = XLSX.write(workbookForExcel(sheets, { customFunctions: NO_CUSTOM_FUNCTIONS, preferDDMMYYYY: false }), {
    type: "buffer",
    bookType: "xlsx",
  });
  const book = XLSX.read(written, { cellFormula: true, cellNF: true });
  return Object.fromEntries(
    book.SheetNames.map((name) => {
      const sheet = book.Sheets[name] ?? {};
      const cells = Object.entries(sheet).filter(([key]) => !key.startsWith("!"));
      return [name, Object.fromEntries(cells.map(([key, cell]) => [key, { t: cell.t, v: cell.v, f: cell.f, z: cell.z === "General" ? undefined : cell.z }]))];
    }),
  );
}

describe("the downloaded file, read back by SheetJS's reader", () => {
  it("holds typed values, formulas with their answers and the shown formats (#612)", () => {
    const sheets: SpreadsheetSheet[] = [
      {
        name: "Data",
        data: [
          [{ v: 1 }, { v: "42" }, { v: true }, { v: "2025-01-03" }, { v: 0.25, f: "0.00%" }, { v: "10:30" }, { v: "1,200" }, { v: "15", f: "@" }, { v: "007" }],
          [{ v: "=A1+1" }, { v: "=DATE(2024,1,2)" }, { v: "=1/0" }, { v: "=XLOOKUP(1,A1:A2,A1:A2)" }, { v: "=Other!A1*2" }],
        ],
      },
      { name: "Other", data: [[5, '=Data!A1&"x"']] },
      { name: "Early", data: [["1900-01-01", "1900-03-01"]] },
    ];
    const read = readBack(sheets);
    assert.deepEqual(read["Data"]?.["A1"], { t: "n", v: 1, f: undefined, z: undefined });
    // A number written as text is the number every formula reads there (#1184).
    assert.deepEqual(read["Data"]?.["B1"], { t: "n", v: 42, f: undefined, z: undefined });
    assert.deepEqual(read["Data"]?.["C1"], { t: "b", v: true, f: undefined, z: undefined });
    assert.deepEqual(read["Data"]?.["D1"], { t: "n", v: 45660, f: undefined, z: "yyyy-mm-dd" });
    assert.deepEqual(read["Data"]?.["F1"], { t: "s", v: "10:30", f: undefined, z: undefined });
    assert.deepEqual(read["Data"]?.["G1"], { t: "n", v: 1200, f: undefined, z: "#,##0" });
    // Text in a Text-format cell, and a code, stay text.
    assert.deepEqual(read["Data"]?.["H1"], { t: "s", v: "15", f: undefined, z: undefined });
    assert.deepEqual(read["Data"]?.["I1"], { t: "s", v: "007", f: undefined, z: undefined });
    assert.deepEqual(read["Data"]?.["E1"], { t: "n", v: 0.25, f: undefined, z: "0.00%" });
    assert.deepEqual(read["Data"]?.["A2"], { t: "n", v: 2, f: "A1+1", z: undefined });
    assert.deepEqual(read["Data"]?.["B2"], { t: "n", v: 45293, f: "DATE(2024,1,2)", z: "MM/DD/YYYY" });
    assert.deepEqual(read["Data"]?.["C2"], { t: "e", v: 7, f: "1/0", z: undefined });
    assert.deepEqual(read["Data"]?.["D2"], { t: "n", v: 1, f: "XLOOKUP(1,A1:A2,A1:A2)", z: undefined });
    assert.deepEqual(read["Data"]?.["E2"], { t: "n", v: 10, f: "Other!A1*2", z: undefined });
    assert.deepEqual(read["Early"]?.["A1"], { t: "n", v: 1, f: undefined, z: "yyyy-mm-dd" });
    assert.deepEqual(read["Early"]?.["B1"], { t: "n", v: 61, f: undefined, z: "yyyy-mm-dd" });
    assert.deepEqual(read["Other"]?.["B1"], { t: "s", v: "1x", f: 'Data!A1&"x"', z: undefined });
  });

  it("writes a structured reference as the A1 reference it stands for, the file carrying no tables (#1090)", () => {
    const sheets: SpreadsheetSheet[] = [
      {
        name: "Data",
        tables: [{ name: "Sales", range: "A1:B3" }],
        data: [
          [{ v: "Region" }, { v: "Amount" }],
          [{ v: "East" }, { v: 10 }],
          [{ v: "West" }, { v: 30 }],
          [{ v: "=Sales[@Region]" }, { v: "=[@Amount]" }],
        ],
      },
      { name: "My Report", data: [[{ v: "=SUM(Sales[Amount])" }, { v: '="Sales[Amount]"' }]] },
    ];
    const read = readBack(sheets);
    assert.deepEqual(read["Data"]?.["A4"], { t: "e", v: 15, f: "#VALUE!", z: undefined });
    assert.deepEqual(read["Data"]?.["B4"], { t: "e", v: 29, f: undefined, z: undefined });
    assert.deepEqual(read["My Report"]?.["A1"], { t: "n", v: 40, f: "SUM(Data!B2:B3)", z: undefined });
    assert.deepEqual(read["My Report"]?.["B1"], { t: "s", v: "Sales[Amount]", f: '"Sales[Amount]"', z: undefined });
  });

  it("writes a structured reference out of a formula stored as a bare value", () => {
    const bare = readSheets([{ name: "S", tables: [{ name: "T", range: "A1:A3" }], data: [["x", "=SUM(T[x])"], [2], [4]] }]) ?? [];
    assert.deepEqual(readBack(bare)["S"]?.["B1"], { t: "n", v: 6, f: "SUM(A2:A3)", z: undefined });
  });

  it("writes a formula with a 3-D reference no function reads as its answer, and one a function reads as a formula", () => {
    const month = (name: string, value: number, formulas: string[] = []): SpreadsheetSheet => ({
      name,
      data: [[{ v: value }, ...formulas.map((v) => ({ v }))]],
    });
    const sheets = [month("Jan", 1, ["=Jan:Mar!A1", "=Jan:Mar!A1+1", "=SUM(Jan:Mar!A1)", "=SUM(IF(TRUE,Jan:Mar!A1,0))"]), month("Feb", 2), month("Mar", 3)];
    const jan = readBack(sheets)["Jan"];
    assert.deepEqual(jan?.["B1"], { t: "e", v: 23, f: undefined, z: undefined });
    assert.deepEqual(jan?.["C1"], { t: "e", v: 23, f: undefined, z: undefined });
    assert.deepEqual(jan?.["D1"], { t: "n", v: 6, f: "SUM(Jan:Mar!A1)", z: undefined });
    assert.deepEqual(jan?.["E1"], { t: "n", v: 6, f: "SUM(IF(TRUE,Jan:Mar!A1,0))", z: undefined });
  });
});
