// Typed total and subtotal rows inside a table's data, as the profile flags them.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { totalRows, totalRowsProblem, type TotalRowsTable } from "../../src/core/totalRows.js";
import { ERROR_SAMPLES } from "../../src/core/calculationErrors.js";
import { executeSpreadsheet } from "../../src/core/plugin.js";

type Cell = number | string | boolean | null | { f: number } | { date: number };

/** A table from row 2 down (row 1 the header), each cell typed unless written `{ f }` (a formula's value) or `{ date }`. */
function tableOf(rows: Cell[][]): TotalRowsTable {
  const width = rows.reduce((widest, row) => Math.max(widest, row.length), 0);
  const cellOf = (cell: Cell | undefined) => {
    if (cell !== null && typeof cell === "object")
      return "f" in cell ? { value: cell.f, blank: false, formula: true, date: false } : { value: cell.date, blank: false, formula: false, date: true };
    return { value: cell ?? "", blank: cell === null || cell === undefined, formula: false, date: false };
  };
  return { rows: rows.map((_, index) => index + 1), columns: Array.from({ length: width }, (_, col) => ({ col, cells: rows.map((row) => cellOf(row[col])) })) };
}

const found = (rows: Cell[][]): string[] => totalRowsProblem(totalRows(tableOf(rows)));

describe("a total row", () => {
  it("is flagged with its label, the rows it sums and its column", () => {
    assert.deepEqual(
      found([
        [1, "a", 10],
        [2, "b", 20],
        [3, "c", 40],
        ["Total", null, 70],
      ]),
      ['total rows inside the data (a SUM or GROUPBY over the column counts them twice): row 5 ("Total") is the sum of rows 2 to 4 in column C'],
    );
  });

  it("needs no label when two columns are its sums", () => {
    assert.match(
      found([
        [10, 1],
        [20, 2],
        [30, 3],
      ]).join(),
      /row 4 is the sum of rows 2 to 3 in columns A and B/,
    );
  });

  it("needs no label when it leaves out the key every row above holds", () => {
    assert.match(
      found([
        [1, 10],
        [2, 20],
        [null, 30],
      ]).join(),
      /row 4 is the sum of rows 2 to 3 in column B/,
    );
  });

  it("reads Japanese and other labels, and a sum within floating rounding", () => {
    assert.match(
      found([
        ["x", 0.1],
        ["y", 0.2],
        ["合計", 0.3],
      ]).join(),
      /row 4 \("合計"\) is the sum/,
    );
    assert.match(
      found([
        ["x", 5],
        ["y", 6],
        ["Grand total:", 11],
      ]).join(),
      /"Grand total:"/,
    );
  });

  it("quotes a label's quotes doubled, and skips a number that is not finite as nansum skips NaN", () => {
    assert.match(
      found([
        ["x", 1],
        ["y", 2],
        ['Total "all"', 3],
      ]).join(),
      /row 4 \("Total ""all"""\)/,
    );
    assert.match(
      found([
        ["x", 1],
        ["y", 2],
        ["z", Number.NaN],
        ["Total", 3],
      ]).join(),
      /row 5 \("Total"\) is the sum of rows 2 to 4/,
    );
  });

  it("finds subtotals and a grand total over them", () => {
    const rows: Cell[][] = [
      ["a", 1],
      ["b", 2],
      ["Subtotal", 3],
      ["c", 4],
      ["d", 5],
      ["Subtotal", 9],
      ["Total", 12],
    ];
    assert.deepEqual(
      totalRows(tableOf(rows)).map(({ row, summed, overTotals }) => ({ row, summed, overTotals })),
      [
        { row: 3, summed: [1, 2], overTotals: false },
        { row: 6, summed: [4, 5], overTotals: false },
        { row: 7, summed: [1, 2, 4, 5], overTotals: true },
      ],
    );
    assert.match(found(rows).join(), /row 8 \("Total"\) is the sum of rows 2 to 6 less the total rows among them in column B/);
  });

  it("does not speak of total rows left out when none lie among the rows summed", () => {
    assert.match(
      found([
        ["x", 1],
        ["y", 2],
        ["Subtotal", 3],
        ["Total", 3],
      ]).join(),
      /row 5 \("Total"\) is the sum of rows 2 to 3 in column B$/,
    );
  });

  it("names the first few and counts the rest", () => {
    const rows = Array.from({ length: ERROR_SAMPLES + 2 }, (): Cell[][] => [
      ["x", 1],
      ["y", 2],
      ["Total", 3],
    ]).flat();
    assert.match(found(rows).join(), /, and 2 more$/);
  });
});

describe("not a total row", () => {
  it("is an id that happens to be the sum of the ids above", () => {
    assert.deepEqual(
      found([
        [1, "a", 10],
        [2, "b", 20],
        [3, "c", null],
      ]),
      [],
    );
  });

  it("is a row whose key column holds a date, a logical or an error rather than nothing", () => {
    assert.deepEqual(
      found([
        [1, 10],
        [2, 20],
        [{ date: 3 }, 30],
      ]),
      [],
    );
    assert.deepEqual(
      found([
        [1, 10],
        [2, 20],
        [true, 30],
      ]),
      [],
    );
  });

  it("is a value equal to one number above, or a sum of one", () => {
    assert.deepEqual(
      found([
        ["x", 5],
        ["Total", 5],
      ]),
      [],
    );
    assert.deepEqual(
      found([
        ["x", 5],
        ["y", null],
        ["Total", 5],
      ]),
      [],
    );
  });

  it("is a row whose numbers do not all match", () => {
    assert.deepEqual(
      found([
        [1, 10],
        [2, 20],
        ["Total", 3, 31],
      ]),
      [],
    );
    assert.deepEqual(
      found([
        ["x", 1],
        ["y", 2],
        ["Total", 3.0001],
      ]),
      [],
    );
  });

  it("is a formula total, which is the model, and a date column, which is not summed", () => {
    assert.deepEqual(
      found([
        ["x", 1],
        ["y", 2],
        ["Total", { f: 3 }],
      ]),
      [],
    );
    assert.deepEqual(
      found([
        ["x", { date: 1 }],
        ["y", { date: 2 }],
        ["Total", { date: 3 }],
      ]),
      [],
    );
  });

  it("is a row labelled by a word that only begins with total, in any script", () => {
    assert.deepEqual(
      found([
        ["a", 1],
        ["b", 2],
        ["Totalé", 3],
      ]),
      [],
    );
    assert.deepEqual(
      found([
        ["a", 1],
        ["b", 2],
        ["Sumα", 3],
      ]),
      [],
    );
    assert.match(
      found([
        ["a", 1],
        ["b", 2],
        ["Total: all", 3],
      ]).join(),
      /row 4 \("Total: all"\)/,
    );
  });

  it("is a row under numbers whose sum overflows to Infinity", () => {
    assert.deepEqual(
      found([
        ["x", Number.MAX_VALUE],
        ["y", Number.MAX_VALUE],
        ["Total", Number.MAX_VALUE],
      ]),
      [],
    );
  });

  it("is a row of zeros under zeros, and a row of text alone", () => {
    assert.deepEqual(
      found([
        ["x", 0],
        ["y", 0],
        ["Total", 0],
      ]),
      [],
    );
    assert.deepEqual(
      found([
        ["x", 1],
        ["y", 2],
        ["Total", "3"],
      ]),
      [],
    );
  });

  it("is nothing in an empty table, or one with no numbers", () => {
    assert.deepEqual(totalRows({ rows: [], columns: [] }), []);
    assert.deepEqual(found([["a"], ["b"], ["Total"]]), []);
    assert.deepEqual(totalRowsProblem([]), []);
  });
});

describe("through the profile", () => {
  it("adds the line to the sheet's problems", async () => {
    const data = [
      ["id", "amt"],
      [1, 10],
      [2, 20],
      ["Total", 30],
    ].map((row) => row.map((v) => ({ v })));
    const { message } = await executeSpreadsheet({}, { title: "t", sheets: [{ name: "S", data }], profile: true });
    assert.match(
      message ?? "",
      /Problems: total rows inside the data \(a SUM or GROUPBY over the column counts them twice\): row 4 \("Total"\) is the sum of rows 2 to 3 in column B\./,
    );
  });
});
