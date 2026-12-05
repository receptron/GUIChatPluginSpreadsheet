import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import { nextSort, sortedRowOrder, withRowOrder, withSortMark } from "../../src/vue/sortView.js";
import { TABLE_ID, columnFromHeadingId, withHeadings } from "../../src/vue/sheetHeadings.js";
import { SpreadsheetError } from "../../src/engine/spreadsheet-errors.js";

describe("nextSort", () => {
  it("cycles ascending, descending, then the stored order, and starts over on another column", () => {
    assert.deepEqual(nextSort(null, 2), { col: 2, direction: "ascending" });
    assert.deepEqual(nextSort({ col: 2, direction: "ascending" }, 2), { col: 2, direction: "descending" });
    assert.equal(nextSort({ col: 2, direction: "descending" }, 2), null);
    assert.deepEqual(nextSort({ col: 2, direction: "descending" }, 0), { col: 0, direction: "ascending" });
  });
});

describe("sortedRowOrder", () => {
  const error = new SpreadsheetError("#DIV/0!");
  const values = [["Header"], [true], ["pear"], [10], [null], [error], [2], ["Apple"], [""], [false]];

  it("puts numbers, text, logical values, then errors ascending, empty cells last, header left out", () => {
    assert.deepEqual(sortedRowOrder(values, { col: 0, direction: "ascending" }, "en"), [6, 3, 7, 2, 9, 1, 5, 4, 8]);
  });

  it("reverses that descending, empty cells still last", () => {
    assert.deepEqual(sortedRowOrder(values, { col: 0, direction: "descending" }, "en"), [5, 1, 9, 2, 7, 3, 6, 4, 8]);
  });

  it("keeps ties, and rows short of the column, in stored order", () => {
    const tied = [["h", "k"], ["a", 1], ["b", 1], ["c"], ["d", 0]];
    assert.deepEqual(sortedRowOrder(tied, { col: 1, direction: "ascending" }, "en"), [4, 1, 2, 3]);
    assert.deepEqual(sortedRowOrder(tied, { col: 1, direction: "descending" }, "en"), [1, 2, 4, 3]);
  });

  it("compares text ignoring case, character by character as Excel does", () => {
    const names = [["h"], ["Item 9"], ["item 10"], ["apple"], ["item 2"]];
    assert.deepEqual(sortedRowOrder(names, { col: 0, direction: "ascending" }, "en"), [3, 2, 4, 1]);
    assert.deepEqual(sortedRowOrder(names, { col: 0, direction: "descending" }, "en"), [1, 4, 2, 3]);
  });

  it("keeps text that differs only in case in stored order", () => {
    const names = [["h"], ["b"], ["B"], ["a"]];
    assert.deepEqual(sortedRowOrder(names, { col: 0, direction: "ascending" }, "en"), [3, 1, 2]);
    assert.deepEqual(sortedRowOrder(names, { col: 0, direction: "descending" }, "en"), [1, 2, 3]);
  });

  it("answers no rows for a sheet that is only a header, or empty", () => {
    assert.deepEqual(sortedRowOrder([["h"]], { col: 0, direction: "ascending" }, "en"), []);
    assert.deepEqual(sortedRowOrder([], { col: 0, direction: "ascending" }, "en"), []);
  });
});

describe("withRowOrder", () => {
  const table = withHeadings(XLSX.utils.sheet_to_html(XLSX.utils.aoa_to_sheet([["h"], ["a"], ["b"], ["c"]]), { id: TABLE_ID, editable: false }));
  const rowIds = (html: string): string[] => [...html.matchAll(/id="spreadsheet-table-(A\d+)"/g)].map((match) => match[1] ?? "");

  it("puts the data rows in the order given, the header first, each cell keeping its id and row number", () => {
    const html = withRowOrder(table, [3, 1, 2]);
    assert.deepEqual(rowIds(html), ["A1", "A4", "A2", "A3"]);
    assert.ok(html.includes('id="spreadsheet-table-row-4">4</th><td'));
    assert.equal(html.length, table.length);
  });

  it("keeps rows the order leaves out after it, and ignores the header and unknown rows in it", () => {
    assert.deepEqual(rowIds(withRowOrder(table, [3])), ["A1", "A4", "A2", "A3"]);
    assert.deepEqual(rowIds(withRowOrder(table, [0, 9, -1, 2, 2])), ["A1", "A3", "A2", "A4"]);
    assert.equal(withRowOrder(table, [1, 2, 3]), table);
  });

  it("leaves anything without a table body unchanged", () => {
    assert.equal(withRowOrder("<table></table>", [1]), "<table></table>");
    assert.equal(withRowOrder("", []), "");
  });
});

describe("sortedRowOrder and withRowOrder, generated sheets", () => {
  const SEED = Number(process.env.SEED ?? Date.now() % 1_000_000);
  const ROUNDS = 300;
  const MAX_ROWS = 12;
  const VALUES: unknown[] = [null, "", 0, -3, 2.5, 100, "a", "B", "b", "item 10", "item 9", true, false, new SpreadsheetError("#N/A")];
  const RANK = (value: unknown): number => {
    if (typeof value === "number") return 0;
    if (typeof value === "string") return value === "" ? 9 : 1;
    if (typeof value === "boolean") return 2;
    return value instanceof SpreadsheetError ? 3 : 9;
  };

  // A small deterministic generator, so a failing seed reproduces.
  const generator = (seed: number) => {
    const state = { value: seed || 1 };
    return (limit: number): number => {
      state.value = (state.value * 1_103_515_245 + 12_345) % 2_147_483_648;
      return state.value % limit;
    };
  };

  it(`shows every data row once, kinds in order, empty cells last, and the rendered rows follow (seed ${SEED})`, () => {
    const next = generator(SEED);
    Array.from({ length: ROUNDS }).forEach(() => {
      const values = Array.from({ length: 1 + next(MAX_ROWS) }, (_, row) => (row === 0 ? ["h"] : [VALUES[next(VALUES.length)]]));
      const direction = next(2) === 0 ? "ascending" : "descending";
      const order = sortedRowOrder(values, { col: 0, direction }, "en");
      assert.deepEqual(
        [...order].sort((a, b) => a - b),
        values.map((_, row) => row).slice(1),
      );
      const ranks = order.map((row) => RANK(values[row]?.[0]));
      const kinds = ranks.filter((rank) => rank !== 9);
      const expected = direction === "ascending" ? [...kinds].sort((a, b) => a - b) : [...kinds].sort((a, b) => b - a);
      assert.deepEqual(ranks, [...expected, ...ranks.filter((rank) => rank === 9)], JSON.stringify({ values, direction, order }));
      const html = withHeadings(XLSX.utils.sheet_to_html(XLSX.utils.aoa_to_sheet(values), { id: TABLE_ID, editable: false }));
      const shown = [...withRowOrder(html, order).matchAll(/id="spreadsheet-table-row-(\d+)"/g)].map((match) => Number(match[1]) - 1);
      assert.deepEqual(shown, [0, ...order]);
    });
  });
});

describe("withSortMark", () => {
  const table = withHeadings(
    XLSX.utils.sheet_to_html(
      XLSX.utils.aoa_to_sheet([
        ["h", "k"],
        ["a", 1],
      ]),
      { id: TABLE_ID, editable: false },
    ),
  );

  it("marks the sorted column's letter only, with its direction", () => {
    const html = withSortMark(table, { col: 1, direction: "descending" });
    assert.ok(html.includes('id="spreadsheet-table-col-B" class="ss-sorted ss-sorted-descending" aria-sort="descending">B</th>'));
    assert.equal(html.split("aria-sort").length, 2);
  });

  it("changes nothing for a column the table lacks", () => {
    assert.equal(withSortMark(table, { col: 5, direction: "ascending" }), table);
  });
});

describe("columnFromHeadingId", () => {
  it("reads a column letter's id, and nothing else", () => {
    assert.equal(columnFromHeadingId("spreadsheet-table-col-A"), 0);
    assert.equal(columnFromHeadingId("spreadsheet-table-col-AB"), 27);
    assert.equal(columnFromHeadingId("spreadsheet-table-row-1"), null);
    assert.equal(columnFromHeadingId("spreadsheet-table-B2"), null);
    assert.equal(columnFromHeadingId("spreadsheet-table-col-"), null);
    assert.equal(columnFromHeadingId("spreadsheet-table-col-a"), null);
    assert.equal(columnFromHeadingId(""), null);
  });
});
