import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { rowsWithin, workbookImport, type StoredXlsxWorkbook } from "../../src/core/xlsxWorkbook.js";
import { readBook, xlsxBytes } from "./xlsxBooks.js";
import { withWorkbookMerges } from "../../src/core/mergedCells.js";
import { toEngineSheet } from "../../src/core/engineSheets.js";
import { calculateSheet } from "../../src/engine/index.js";
import { MAX_IMPORTED_CELLS, MAX_IMPORTED_ROWS } from "../../src/core/importCellBudget.js";

const book = (sheets: Record<string, Record<string, unknown>>, Workbook?: StoredXlsxWorkbook["Workbook"]): StoredXlsxWorkbook => ({
  SheetNames: Object.keys(sheets),
  Sheets: sheets,
  Workbook,
});

describe("workbookImport: a SheetJS workbook as sheets", () => {
  it("keeps the sheets in order with their values, formulas and formats, through a written file", () => {
    const bytes = xlsxBytes([
      ["Data", { "!ref": "A1:C2", A1: { t: "s", v: "Region" }, B1: { t: "n", v: 1200, z: "#,##0" }, C1: { t: "b", v: true }, A2: { t: "e", v: 7 } }],
      ["Summary", { "!ref": "A1:B1", B1: { t: "n", v: 1200, f: '_xlfn.XLOOKUP("Region",Data!A1:A2,Data!B1:B2)' } }],
    ]);
    const { sheets, report } = workbookImport(readBook(bytes));
    assert.deepEqual(sheets, [
      { name: "Data", data: [[{ v: "Region" }, { v: 1200, f: "#,##0" }, { v: true }], [{ v: "=#DIV/0!" }]] },
      { name: "Summary", data: [[null, { v: '=XLOOKUP("Region",Data!A1:A2,Data!B1:B2)' }]] },
    ]);
    assert.deepEqual(
      report.sheets.map(({ name, rows, columns, formulas }) => ({ name, rows, columns, formulas })),
      [
        { name: "Data", rows: 2, columns: 3, formulas: 0 },
        { name: "Summary", rows: 1, columns: 2, formulas: 1 },
      ],
    );
  });

  it("opens an empty sheet as one empty row, and leaves chart sheets out", () => {
    const { sheets, report } = workbookImport(book({ Empty: { "!ref": "A1" }, Chart1: { "!type": "chart" }, Other: { "!type": "dialog" } }));
    assert.deepEqual(sheets, [{ name: "Empty", data: [[]] }]);
    assert.deepEqual(report.leftOut, ["Chart1", "Other"]);
    assert.equal(report.sheets[0]?.rows, 0);
  });

  it("marks hidden sheets and lists the workbook's own defined names", () => {
    const names = [{ Name: "Rate" }, { Name: "_xlnm.Print_Area" }, { Name: "_xlnm._FilterDatabase" }];
    const { report } = workbookImport(
      book({ A: { A1: { t: "n", v: 1 } }, B: { A1: { t: "n", v: 2 } } }, { Names: names, Sheets: [{ Hidden: 0 }, { Hidden: 2 }] }),
    );
    assert.deepEqual(
      report.sheets.map((sheet) => sheet.hidden),
      [false, true],
    );
    assert.deepEqual(report.definedNames, [{ name: "Rate", reason: "its definition could not be read" }]);
  });

  it("skips a defined name a malformed file left without a name", () => {
    const { report } = workbookImport(book({ S: { A1: { t: "n", v: 1 } } }, { Names: [{ Name: undefined }, { Name: "" }, { Name: 7 }, { Name: "Rate" }] }));
    assert.deepEqual(report.definedNames, [{ name: "Rate", reason: "its definition could not be read" }]);
  });

  it("keeps a formula reading a defined name as its saved value, the spilled parts of its array included", () => {
    const sheet = {
      A1: { t: "n", v: 5, f: "Rate*2", F: "A1:A2", D: true },
      A2: { t: "n", v: 6, F: "A1:A2" },
      B1: { t: "n", v: 1, f: "SEQUENCE(2)", F: "B1:B2", D: true },
      B2: { t: "n", v: 2, F: "B1:B2" },
      C1: { t: "n", v: 3, f: "[1]Book!A1" },
      D1: { t: "n", v: 15, f: "rate*3" },
    };
    const { sheets, report } = workbookImport(book({ S: sheet }, { Names: [{ Name: "Rate" }] }));
    assert.deepEqual(sheets[0]?.data, [[{ v: 5 }, { v: "=SEQUENCE(2)" }, { v: 3 }, { v: 15 }], [{ v: 6 }]]);
    assert.deepEqual(report.keptAsValues, { external: 1, table: 0, name: 2 });
    assert.equal(report.namesRead.length, 1, "a name read in two spellings is one name");
    assert.equal(report.sheets[0]?.formulas, 1);
  });

  it("keeps an array formula (Ctrl+Shift+Enter) at its top-left cell, with the range it answers", () => {
    const sheet = { C2: { t: "n", v: 123, f: "123", F: "C2:C5" }, C3: { t: "n", v: 123, F: "C2:C5" }, D1: { t: "n", v: 21, f: "SUM({1,2,3})", F: "D1" } };
    const { sheets } = workbookImport(book({ S: sheet }));
    assert.deepEqual(sheets[0]?.data, [
      [null, null, null, { v: "=SUM({1,2,3})" }],
      [null, null, { v: "=123" }],
    ]);
    assert.deepEqual(sheets[0]?.arrayFormulas?.toSorted(), ["C2:C5", "D1"]);
  });

  it("records no range for a dynamic-array formula, a formula kept as its saved value, or a sheet without array formulas", () => {
    const dynamic = { B1: { t: "n", v: 1, f: "SEQUENCE(2)", F: "B1:B2", D: true }, B2: { t: "n", v: 2, F: "B1:B2" } };
    const kept = { A1: { t: "n", v: 3, f: "[1]Book!A1:A2", F: "A1:A2" }, A2: { t: "n", v: 4, F: "A1:A2" } };
    const { sheets } = workbookImport(book({ D: dynamic, K: kept, P: { A1: { t: "n", v: 1 } } }));
    sheets.forEach((sheet) => assert.equal("arrayFormulas" in sheet, false, sheet.name));
    assert.deepEqual(sheets[1]?.data, [[{ v: 3 }], [{ v: 4 }]]);
  });

  it("moves the dates of a 1904 workbook to the 1900 calendar, and nothing else", () => {
    const sheet = { A1: { t: "n", v: 0, z: "yyyy-mm-dd" }, B1: { t: "n", v: 10, z: "0.00" }, C1: { t: "n", v: 1, f: "TODAY()", z: "yyyy-mm-dd" } };
    const { sheets, report } = workbookImport(book({ S: sheet }, { WBProps: { date1904: true } }));
    assert.deepEqual(sheets[0]?.data, [
      [
        { v: 1462, f: "yyyy-mm-dd" },
        { v: 10, f: "0.00" },
        { v: "=TODAY()", f: "yyyy-mm-dd" },
      ],
    ]);
    assert.equal(report.date1904, true);
  });

  it("cuts a huge sheet to the rows that fit in the cell limit", () => {
    const COLUMNS = 200;
    const ROWS = 6000;
    // One cell per row in column GR, the 200th, so every row is 200 cells wide.
    const big: Record<string, unknown> = Object.fromEntries(Array.from({ length: ROWS }, (_, row): [string, unknown] => [`GR${row + 1}`, { t: "n", v: row }]));
    const { sheets, report } = workbookImport(book({ Big: big }));
    const kept = Math.floor(MAX_IMPORTED_CELLS / COLUMNS);
    assert.equal(sheets[0]?.data.length, kept);
    assert.deepEqual(report.sheets[0] && { rows: report.sheets[0].rows, totalRows: report.sheets[0].totalRows }, { rows: kept, totalRows: ROWS });
  });

  it("keeps a sheet's merged cells, those below an uncut sheet's last value included", () => {
    const merges = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: 3 } },
      { s: { r: 9, c: 1 }, e: { r: 11, c: 1 } },
    ];
    const { sheets } = workbookImport(book({ Report: { A1: { t: "s", v: "Title" }, "!merges": merges }, Plain: { A1: { t: "n", v: 1 } } }));
    assert.deepEqual(sheets, [
      { name: "Report", data: [[{ v: "Title" }]], merges: ["A1:D1", "B10:B12"] },
      { name: "Plain", data: [[{ v: 1 }]] },
    ]);
  });

  it("keeps a sheet's array formula ranges beside its merged cells, and both still apply once the sheet is opened", () => {
    const sheet = { A1: { t: "s", v: "Title" }, C2: { t: "n", v: 7, f: "7", F: "C2:C3" }, "!merges": [{ s: { r: 0, c: 0 }, e: { r: 0, c: 1 } }] };
    const { sheets } = workbookImport(book({ S: sheet }));
    assert.deepEqual(sheets[0], { name: "S", data: [[{ v: "Title" }], [null, null, { v: "=7" }]], arrayFormulas: ["C2:C3"], merges: ["A1:B1"] });
    const merged = withWorkbookMerges(sheets).sheets;
    assert.deepEqual([merged[0]?.arrayFormulas, merged[0]?.merges], [["C2:C3"], ["A1:B1"]]);
    const engineSheets = merged.map(toEngineSheet);
    const values = engineSheets[0] && calculateSheet(engineSheets[0], engineSheets, { skipFormatting: true }).data;
    assert.equal(values?.[2]?.[2], 7, "the array formula still answers its whole range");
  });

  it("leaves out the merged cells below the rows a cut sheet loaded", () => {
    const merges = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: 1 } },
      { s: { r: MAX_IMPORTED_ROWS - 1, c: 0 }, e: { r: MAX_IMPORTED_ROWS, c: 0 } },
      { s: { r: MAX_IMPORTED_ROWS, c: 0 }, e: { r: MAX_IMPORTED_ROWS, c: 1 } },
    ];
    const { sheets } = workbookImport(book({ Far: { A1: { t: "n", v: 1 }, A1048576: { t: "n", v: 2 }, "!merges": merges } }));
    assert.deepEqual(sheets[0]?.merges, ["A1:B1", `A${MAX_IMPORTED_ROWS}:A${MAX_IMPORTED_ROWS + 1}`]);
  });

  it("counts only the formulas of the rows loaded", () => {
    const sheet = { A1: { t: "n", v: 1, f: "1" }, A1048576: { t: "n", v: 2, f: "Rate", F: "A1048576:B1048576" } };
    const { report } = workbookImport(book({ Far: sheet }, { Names: [{ Name: "Rate" }] }));
    assert.equal(report.sheets[0]?.formulas, 1);
    assert.deepEqual(report.keptAsValues, { external: 0, table: 0, name: 0 });
  });

  it("counts a far-away cell's empty rows against the row limit, so a sparse sheet cannot grow without end", () => {
    const { sheets, report } = workbookImport(book({ Far: { A1: { t: "n", v: 1 }, A1048576: { t: "n", v: 2 } } }));
    assert.equal(sheets[0]?.data.length, MAX_IMPORTED_ROWS);
    assert.equal(report.sheets[0]?.totalRows, 1048576);
  });

  it("leaves out a cell a malformed file places past the last row or column, and keeps the rest", () => {
    const sheet = { A1: { t: "n", v: 1 }, A1048577: { t: "n", v: 2 }, A4294967296: { t: "n", v: 3 }, XFE1: { t: "n", v: 4 }, XFD1048576: { t: "n", v: 5 } };
    const { sheets, report } = workbookImport(book({ Edge: sheet }));
    assert.deepEqual(sheets[0]?.data[0], [{ v: 1 }]);
    assert.equal(report.sheets[0]?.totalRows, 1048576);
  });
});

describe("rowsWithin", () => {
  it("keeps the leading rows whose cells fit, an empty row counting as one", () => {
    assert.equal(rowsWithin([], 10), 0);
    assert.equal(rowsWithin([3, 3, 3], 9), 3);
    assert.equal(rowsWithin([3, 3, 3], 8), 2);
    assert.equal(rowsWithin([0, 0, 0], 2), 2);
    assert.equal(rowsWithin([11], 10), 0);
  });
});
