import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { correctedOdsWorkbook } from "../../src/core/odsWorkbook.js";
import type { OdsTable } from "../../src/core/odsContent.js";
import type { StoredXlsxWorkbook } from "../../src/core/xlsxWorkbook.js";

const parsed = (): StoredXlsxWorkbook => ({
  SheetNames: ["O&apos;Brien", "Data"],
  Sheets: {
    "O&apos;Brien": {
      "!ref": "A1:C3",
      A1: { t: "n", v: 5, f: "[Data.B4]+1" },
      B1: { t: "s", v: "Hello", w: "Hello" },
      C1: { t: "n", v: 0 },
      A2: { t: "n", v: 7, f: "SUM([.$A$1])" },
      A3: { t: "n", v: 9, f: "1" },
    },
    Data: { "!ref": "A1:B2", A1: { t: "n", v: 1, F: "E1:G2" }, B2: { t: "n", v: 2, f: "1+1", F: "B2:B3" } },
  },
  Workbook: { Sheets: [{}, { Hidden: 0 }] },
});

const tables: OdsTable[] = [
  {
    name: "O'Brien",
    hidden: false,
    storedCells: 6,
    cells: [
      { row: 0, col: 0, rows: 1, cols: 1, formula: "of:=[$Data.B4]+1" },
      { row: 0, col: 1, rows: 1, cols: 1, text: "Hello " },
      { row: 0, col: 2, rows: 1, cols: 1, serial: 1 },
      { row: 1, col: 0, rows: 1, cols: 1, formula: "of:=SUM([.$A$1])" },
      { row: 2, col: 0, rows: 1, cols: 1, formula: "of:=['file:///x.ods'#$S.A1]" },
      { row: 3, col: 0, rows: 1, cols: 2, formula: 'of:=""' },
    ],
  },
  { name: "Data", hidden: true, storedCells: 1, cells: [{ row: 1, col: 1, rows: 1, cols: 1, formula: "of:=1+1", matrix: { rows: 2, cols: 1 } }] },
];

describe("correctedOdsWorkbook: SheetJS's reading corrected from content.xml", () => {
  it("writes formulas from the file, keeps a saved value where one cannot be read, and counts it", () => {
    const { workbook, unreadable } = correctedOdsWorkbook(parsed(), tables);
    const sheet = workbook.Sheets["O'Brien"];
    assert.deepEqual(sheet?.["A1"], { t: "n", v: 5, f: "Data!B4+1" });
    assert.deepEqual(sheet?.["A2"], { t: "n", v: 7, f: "SUM($A$1)" });
    assert.deepEqual(sheet?.["A3"], { t: "n", v: 9 });
    assert.equal(unreadable, 1);
  });

  it("keeps text as written, counts dates from the file's day zero, and puts back formulas SheetJS dropped", () => {
    const sheet = correctedOdsWorkbook(parsed(), tables).workbook.Sheets["O'Brien"];
    assert.deepEqual(sheet?.["B1"], { t: "s", v: "Hello ", w: "Hello " });
    assert.deepEqual(sheet?.["C1"], { t: "n", v: 1 });
    assert.deepEqual(sheet?.["A4"], { t: "s", v: "", f: '""' });
    assert.deepEqual(sheet?.["B4"], { t: "s", v: "", f: '""' });
  });

  it("keeps array ranges to their own sheet, decodes names, marks hidden sheets, and leaves the input untouched", () => {
    const input = parsed();
    const before = JSON.stringify(input);
    const { workbook } = correctedOdsWorkbook(input, tables);
    assert.deepEqual(workbook.SheetNames, ["O'Brien", "Data"]);
    assert.deepEqual(workbook.Sheets["Data"]?.["A1"], { t: "n", v: 1 });
    assert.deepEqual(workbook.Sheets["Data"]?.["B2"], { t: "n", v: 2, f: "1+1", F: "B2:B3" });
    assert.deepEqual(workbook.Workbook?.Sheets, [{ Hidden: 0 }, { Hidden: 1 }]);
    assert.equal(JSON.stringify(input), before);
  });

  it("gives a repeated array cell its range at the anchor only, as LibreOffice reads it", () => {
    const copied = { t: "n", v: 1, f: "1", F: "A1:A1" };
    const sheet = { "!ref": "A1:B2", A1: copied, B1: copied, A2: copied, B2: copied };
    const repeated: OdsTable = {
      name: "S",
      hidden: false,
      storedCells: 8,
      cells: [{ row: 0, col: 0, rows: 2, cols: 2, formula: "of:=1", matrix: { rows: 1, cols: 1 } }],
    };
    const { workbook } = correctedOdsWorkbook({ SheetNames: ["S"], Sheets: { S: sheet } }, [repeated]);
    assert.deepEqual(workbook.Sheets["S"]?.["A1"], copied);
    ["B1", "A2", "B2"].forEach((address) => assert.deepEqual(workbook.Sheets["S"]?.[address], { t: "n", v: 1, f: "1" }));
  });

  it("keeps a sheet with malformed repeat counts as SheetJS reads it", () => {
    const sheet = { "!ref": "A1", A1: { t: "s", v: "next", f: "[.B1]" } };
    const malformed: OdsTable = {
      name: "S",
      hidden: true,
      storedCells: 1,
      malformedRepeats: true,
      cells: [{ row: 0, col: 0, rows: 1, cols: 1, text: "zero" }],
    };
    const { workbook, unreadable } = correctedOdsWorkbook({ SheetNames: ["S"], Sheets: { S: sheet } }, [malformed]);
    assert.deepEqual([workbook.Sheets["S"], workbook.Workbook?.Sheets?.[0]?.Hidden, unreadable], [sheet, 1, 0]);
  });

  it("leaves out the merged cells SheetJS read, which the .ods import does not keep, on every sheet", () => {
    const merges = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 1 } }];
    const sheet = { "!ref": "A1:B1", "!merges": merges, A1: { t: "n", v: 1 } };
    const malformed: OdsTable = { name: "M", hidden: false, storedCells: 1, malformedRepeats: true, cells: [] };
    const read: OdsTable = { name: "S", hidden: false, storedCells: 1, cells: [] };
    const { workbook } = correctedOdsWorkbook({ SheetNames: ["S", "M", "N"], Sheets: { S: sheet, M: sheet, N: sheet } }, [read, malformed]);
    ["S", "M", "N"].forEach((name) => assert.deepEqual(workbook.Sheets[name], { "!ref": "A1:B1", A1: { t: "n", v: 1 } }, name));
    assert.deepEqual(sheet["!merges"], merges);
  });

  it("drops a formula it has no stored text for, and passes a workbook with no tables through", () => {
    const { workbook, unreadable } = correctedOdsWorkbook(parsed(), []);
    assert.equal(unreadable, 4);
    assert.deepEqual(workbook.Sheets["O'Brien"]?.["B1"], { t: "s", v: "Hello", w: "Hello" });
    assert.deepEqual(correctedOdsWorkbook({ SheetNames: [], Sheets: {} }, tables), {
      workbook: { SheetNames: [], Sheets: {}, Workbook: { Sheets: [] } },
      unreadable: 0,
    });
  });
});

describe("correctedOdsWorkbook at scale", () => {
  // A lookup that searched every repeated block for every cell took quadratic time here. The time is asserted, as a
  // test's timeout cannot stop code that never yields.
  const ROWS = 200_000;
  const TIME_LIMIT_MS = 40_000;
  it("corrects many repeated blocks in one pass", () => {
    const started = performance.now();
    const cells = Array.from({ length: ROWS }, (_, index) => ({ row: 2 * index, col: 0, rows: 2, cols: 1, formula: "of:=[.B1]" }));
    const sheet = Object.fromEntries(Array.from({ length: 2 * ROWS }, (_, row) => [`A${row + 1}`, { t: "n", v: 1, f: "B1" }]));
    const { workbook, unreadable } = correctedOdsWorkbook({ SheetNames: ["S"], Sheets: { S: sheet } }, [
      { name: "S", hidden: false, cells, storedCells: 2 * ROWS },
    ]);
    assert.equal(unreadable, 0);
    assert.deepEqual(workbook.Sheets["S"]?.[`A${2 * ROWS}`], { t: "n", v: 1, f: "B1" });
    assert.ok(performance.now() - started < TIME_LIMIT_MS, `took ${performance.now() - started} ms`);
  });

  it("visits at most the cell budget, whatever spans a table that skipped the count check claims", () => {
    const BUDGET = 1000;
    const huge = { row: 0, col: 0, rows: 2147483647, cols: 16384, formula: "of:=1", matrix: { rows: 2147483647, cols: 16384 } };
    const claimed = [{ name: "S", hidden: false, cells: [huge, huge, huge], storedCells: 0 }];
    const { workbook } = correctedOdsWorkbook({ SheetNames: ["S"], Sheets: { S: {} } }, claimed, BUDGET);
    assert.equal(Object.keys(workbook.Sheets["S"] ?? {}).length, BUDGET);
  });
});
