import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { EXCEL_COLUMNS, EXCEL_ROWS, readSheetLayout, TALLEST_ROW_PX, WIDEST_COLUMN_PX } from "../../src/core/sheetLayout.ts";
import { sheetLayoutProblems, sheetLayoutProblemsNote } from "../../src/core/sheetLayoutProblems.ts";
import { toEngineSheet } from "../../src/core/engineSheets.ts";

describe("readSheetLayout", () => {
  it("reads columns by letter or span, rows by number or span, and the frozen panes", () => {
    const { layout, problems } = readSheetLayout({
      columns: [
        { column: "A", width: 180 },
        { column: "d:c", hidden: true },
      ],
      rows: [
        { row: 1, height: 32 },
        { row: "8:9", hidden: true },
        { row: " 12 ", hidden: true },
      ],
      freeze: { rows: 1, columns: 2 },
    });
    assert.deepEqual(problems, []);
    assert.deepEqual(layout.columns, [
      { first: 0, last: 0, size: 180 },
      { first: 2, last: 3, hidden: true },
    ]);
    assert.deepEqual(layout.rows, [
      { first: 0, last: 0, size: 32 },
      { first: 7, last: 8, hidden: true },
      { first: 11, last: 11, hidden: true },
    ]);
    assert.deepEqual(layout.freeze, { rows: 1, columns: 2 });
  });

  it("is empty for a sheet that writes no layout", () => {
    assert.deepEqual(readSheetLayout({}), { layout: { columns: [], rows: [], freeze: { rows: 0, columns: 0 } }, problems: [] });
  });

  it("reaches the last row and column Excel has, and no further", () => {
    const { layout, problems } = readSheetLayout({
      columns: [
        { column: "XFD", hidden: true },
        { column: "XFE", hidden: true },
      ],
      rows: [
        { row: `11:${EXCEL_ROWS}`, hidden: true },
        { row: EXCEL_ROWS + 1, hidden: true },
      ],
    });
    assert.deepEqual(layout.columns, [{ first: EXCEL_COLUMNS - 1, last: EXCEL_COLUMNS - 1, hidden: true }]);
    assert.deepEqual(layout.rows, [{ first: 10, last: EXCEL_ROWS - 1, hidden: true }]);
    assert.equal(problems.length, 2);
  });

  it("leaves out what cannot be read, naming each, and keeps the rest of an entry", () => {
    const { layout, problems } = readSheetLayout({
      columns: [{ column: "B", width: "wide", hidden: true }, { column: "1" }, "C", { column: "C" }, { column: "D", width: WIDEST_COLUMN_PX + 1 }],
      rows: [
        { row: 0, hidden: true },
        { row: 2.5, hidden: true },
        { row: 3, height: 0, hidden: "yes" },
        { row: 4, height: TALLEST_ROW_PX },
      ],
      freeze: { rows: -1, columns: 1.5 },
    });
    assert.deepEqual(layout.columns, [{ first: 1, last: 1, hidden: true }]);
    assert.deepEqual(layout.rows, [{ first: 3, last: 3, size: TALLEST_ROW_PX }]);
    assert.deepEqual(layout.freeze, { rows: 0, columns: 0 });
    assert.deepEqual(problems, [
      'columns entry 1: width "wide" is not a number of pixels above 0 and at most 1790',
      'columns entry 2: column "1" is not a column or columns such as "C" or "C:E"',
      "columns entry 3 is not an object",
      "columns entry 4 sets none of width, hidden, level and collapsed",
      "columns entry 5: width 1791 is not a number of pixels above 0 and at most 1790",
      'rows entry 1: row 0 is not a row number or rows such as 5 or "5:9"',
      'rows entry 2: row 2.5 is not a row number or rows such as 5 or "5:9"',
      "rows entry 3: height 0 is not a number of pixels above 0 and at most 545",
      'rows entry 3: hidden "yes" is not true or false',
      "freeze.rows -1 is not a whole number from 0 to 1048575",
      "freeze.columns 1.5 is not a whole number from 0 to 16383",
    ]);
  });

  it("names a list that is no list and a freeze that is no object, and a missing key", () => {
    const { problems } = readSheetLayout({ columns: { A: 10 }, rows: "1:2", freeze: 1 });
    assert.deepEqual(problems, ["columns is not a list of entries", "rows is not a list of entries", 'freeze is not { "rows": n, "columns": m }']);
    assert.deepEqual(readSheetLayout({ rows: [{ hidden: true }] }).problems, ['rows entry 1: row missing is not a row number or rows such as 5 or "5:9"']);
  });
});

describe("sheetLayoutProblems", () => {
  it("names each problem by its sheet, and says nothing for a readable workbook", () => {
    const found = sheetLayoutProblems([
      { name: "A", data: [], columns: [{ column: "?", width: 1 }] },
      { name: "B", data: [], freeze: { rows: 1 } },
    ]);
    assert.equal(found.count, 1);
    assert.match(
      sheetLayoutProblemsNote(found),
      /^ 1 layout part\(s\) \(columns, rows, freeze, hidden\) could not be read and are left out: A: columns entry 1: column "\?"/,
    );
    assert.equal(sheetLayoutProblemsNote(sheetLayoutProblems([{ name: "A", data: [] }])), "");
  });
});

describe("toEngineSheet", () => {
  it("carries the rows a sheet hides, and nothing more for a sheet that hides none", () => {
    assert.deepEqual(
      toEngineSheet({
        name: "S",
        data: [[1]],
        rows: [
          { row: "2:3", hidden: true },
          { row: 5, height: 20 },
        ],
      }),
      {
        name: "S",
        data: [[1]],
        hiddenRows: [{ first: 1, last: 2 }],
      },
    );
    assert.deepEqual(toEngineSheet({ name: "S", data: [[1]], rows: [{ row: 2, hidden: false }] }), { name: "S", data: [[1]] });
  });
});
