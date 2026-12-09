import { describe, it } from "node:test";
import assert from "node:assert";
import * as XLSX from "xlsx";
import { columnEntriesOf, hiddenAxesOf, hiddenRuns, rowEntriesOf } from "../../src/core/xlsxHiddenAxes.js";
import { workbookImport } from "../../src/core/xlsxWorkbook.js";
import { readSheetLayout } from "../../src/core/sheetLayout.js";
import { readBook } from "./xlsxBooks.js";

const sparse = (length: number, at: Record<number, unknown>): unknown[] => {
  const list: unknown[] = [];
  list.length = length;
  Object.entries(at).forEach(([index, entry]) => (list[Number(index)] = entry));
  return list;
};

describe("hiddenRuns", () => {
  it("joins consecutive hidden indexes into runs and splits at a shown one", () => {
    const entries = [{ hidden: true }, { hidden: true }, { hpx: 20 }, { hidden: true }, null, { hidden: true }, { hidden: true }];
    assert.deepEqual(hiddenRuns(entries), [
      { first: 0, last: 1 },
      { first: 3, last: 3 },
      { first: 5, last: 6 },
    ]);
  });

  it("reads a sparse list without visiting its gaps, a gap being shown", () => {
    assert.deepEqual(hiddenRuns(sparse(1_048_576, { 4: { hidden: true }, 5: { hidden: true }, 1_048_575: { hidden: true } })), [
      { first: 4, last: 5 },
      { first: 1_048_575, last: 1_048_575 },
    ]);
  });

  it("hides nothing for what is not a list of hidden entries", () => {
    [undefined, null, 3, "rows", {}, [], [null], [{ hidden: false }], [{ hidden: 1 }], [{ hidden: "true" }], [[{ hidden: true }]]].forEach((entries) =>
      assert.deepEqual(hiddenRuns(entries), [], JSON.stringify(entries)),
    );
  });
});

describe("hiddenAxesOf", () => {
  it("names hidden rows by number and hidden columns by letter, a run as a span", () => {
    const sheet = {
      "!rows": [null, { hidden: true }, { hidden: true }, null, { hidden: true }],
      "!cols": sparse(28, { 0: { hidden: true }, 26: { hidden: true }, 27: { hidden: true } }),
    };
    assert.deepEqual(hiddenAxesOf(sheet), {
      rows: [
        { row: "2:3", hidden: true },
        { row: "5", hidden: true },
      ],
      columns: [
        { column: "A", hidden: true },
        { column: "AA:AB", hidden: true },
      ],
    });
  });

  it("gives no field for a sheet hiding nothing, so a workbook without layout opens as before", () => {
    assert.deepEqual(hiddenAxesOf({}), {});
    assert.deepEqual(hiddenAxesOf({ "!rows": [{ hpx: 30 }], "!cols": [{ wpx: 90 }] }), {});
  });

  it("gives entries the sheet layout reads without a problem", () => {
    const { layout, problems } = readSheetLayout({ ...hiddenAxesOf({ "!rows": [{ hidden: true }], "!cols": sparse(16_384, { 16_383: { hidden: true } }) }) });
    assert.deepEqual(problems, []);
    assert.deepEqual([layout.rows, layout.columns], [[{ first: 0, last: 0, hidden: true }], [{ first: 16_383, last: 16_383, hidden: true }]]);
  });
});

/** A list of two entries, the first left empty, which SheetJS skips as it skips a null one. */
const secondOnly = <T>(entry: T): T[] => {
  const list: T[] = [];
  list[1] = entry;
  return list;
};

describe("opening an .xlsx that hides rows and columns", () => {
  const written = (sheet: XLSX.WorkSheet): Uint8Array => {
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, sheet, "S");
    return new Uint8Array(XLSX.write(workbook, { type: "array", bookType: "xlsx" }));
  };
  const cells = { A1: { t: "n", v: 1 }, A2: { t: "n", v: 2 }, A3: { t: "n", v: 3 }, B1: { t: "n", v: 4 }, "!ref": "A1:B3" };

  it("keeps them as the sheet's rows and columns", () => {
    const opened = workbookImport(readBook(written({ ...cells, "!rows": secondOnly({ hidden: true }), "!cols": secondOnly({ hidden: true }) }))).sheets[0];
    assert.deepEqual([opened?.rows, opened?.columns], [[{ row: "2", hidden: true }], [{ column: "B", hidden: true }]]);
  });

  it("adds no layout to a sheet that hides nothing", () => {
    const opened = workbookImport(readBook(written(cells))).sheets[0];
    assert.deepEqual([opened && "rows" in opened, opened && "columns" in opened], [false, false]);
  });
});

describe("rowEntriesOf and columnEntriesOf", () => {
  it("write each span that sets something as an entry naming its rows or columns, with its size and hidden flag", () => {
    const spans = [
      { first: 0, last: 0, size: 30 },
      { first: 2, last: 4, hidden: true },
      { first: 6, last: 6, hidden: false },
      { first: 27, last: 27, size: 12, hidden: true },
    ];
    assert.deepStrictEqual(rowEntriesOf(spans), [
      { row: "1", height: 30 },
      { row: "3:5", hidden: true },
      { row: "28", height: 12, hidden: true },
    ]);
    assert.deepStrictEqual(columnEntriesOf(spans), [
      { column: "A", width: 30 },
      { column: "C:E", hidden: true },
      { column: "AB", width: 12, hidden: true },
    ]);
    const { layout } = readSheetLayout({ rows: rowEntriesOf(spans), columns: columnEntriesOf(spans) });
    assert.deepStrictEqual([layout.rows, layout.columns], [spans.filter(({ hidden }) => hidden !== false), spans.filter(({ hidden }) => hidden !== false)]);
  });
});
