import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import { rowsToLeaveOut, withoutColumns, withRowHeights } from "../../src/vue/sheetLayoutView.js";
import { TABLE_ID, withHeadings } from "../../src/vue/sheetHeadings.js";
import { withoutRows } from "../../src/vue/filterView.js";
import { withRowOrder } from "../../src/vue/sortView.js";
import { headingColumns, withColumnWidths, withResizeHandles, widthsAtDragStart } from "../../src/vue/columnWidths.js";
import { renderedSheet as render } from "./renderedSheet.js";

const table = render([
  ["h", "k", "m", "n"],
  ["a", 1, "<b>", 3],
  ["b", null, 5, 6],
]);
const cellIds = (html: string): string[] => [...html.matchAll(/<td[^>]*id="spreadsheet-table-([A-Z]+\d+)"/g)].map((match) => match[1] ?? "");

describe("withoutColumns", () => {
  it("takes the hidden columns' cells and letters out, every other cell keeping its id", () => {
    const html = withoutColumns(table, (col) => col === 1 || col === 3);
    assert.deepEqual(headingColumns(html), [0, 2]);
    assert.deepEqual(cellIds(html), ["A1", "C1", "A2", "C2", "A3", "C3"]);
    assert.match(html, /&lt;b&gt;/);
  });

  it("is the table as it is when no column is hidden, and keeps the row numbers when every one is", () => {
    assert.equal(
      withoutColumns(table, () => false),
      table,
    );
    const none = withoutColumns(table, () => true);
    assert.deepEqual(cellIds(none), []);
    assert.equal((none.match(/scope="row"/g) ?? []).length, 3);
  });

  it("goes with the drawing that follows: filters, resize handles and widths see only the columns left", () => {
    const html = withoutRows(
      withoutColumns(table, (col) => col === 0),
      new Set([1]),
    );
    const sized = withColumnWidths(withResizeHandles(html), widthsAtDragStart(null, { corner: 30, columns: new Map([[1, 50]]) }));
    assert.deepEqual(cellIds(sized), ["B1", "C1", "D1", "B3", "C3", "D3"]);
    assert.equal((sized.match(/<col /g) ?? []).length, 4);
  });
});

describe("withRowHeights", () => {
  it("draws each row given a height at least that tall, after a sort moved it", () => {
    const sorted = withRowOrder(table, [0, 2, 1]);
    const html = withRowHeights(sorted, (row) => (row === 2 ? 40 : undefined));
    assert.equal((html.match(/<tr style="height:40px"><th scope="row" id="spreadsheet-table-row-3"/g) ?? []).length, 1);
    assert.equal((html.match(/<tr style=/g) ?? []).length, 1);
  });

  it("is the table as it is when no row has a height", () => {
    assert.equal(
      withRowHeights(table, () => undefined),
      table,
    );
  });
});

// A title merged across A:D over a row of four cells, drawn as the card draws merges.
const mergedTitle = (): string => {
  const sheet = XLSX.utils.aoa_to_sheet([["Title"], [1, 2, 3, 4]]);
  return withHeadings(
    XLSX.utils.sheet_to_html({ ...sheet, "!ref": "A1:D2", "!merges": [{ s: { r: 0, c: 0 }, e: { r: 0, c: 3 } }] }, { id: TABLE_ID, editable: false }),
  );
};
const letterCount = (html: string): number => (html.match(/<th scope="col"/g) ?? []).length;
/** The columns each body row's cells stand in, colspans counted. */
const rowWidths = (html: string): number[] =>
  (html.match(/<tr>[\s\S]*?<\/tr>/g) ?? [])
    .filter((row) => row.includes("<td"))
    .map((row) => (row.match(/<td[^>]*>/g) ?? []).reduce((sum, td) => sum + Number(/colspan="(\d+)"/.exec(td)?.[1] ?? 1), 0));
const colspanOf = (html: string, id: string): string | undefined =>
  new RegExp(`<td[^>]*id="${TABLE_ID}-${id}"[^>]*>`).exec(html)?.[0].match(/colspan="(\d+)"/)?.[1];

describe("withoutColumns over a merged cell", () => {
  it("narrows the merged cell to the columns of its block that show, so every row stands in as many columns as the letters", () => {
    const html = withoutColumns(mergedTitle(), (col) => col === 1 || col === 2);
    assert.equal(colspanOf(html, "A1"), "2");
    assert.deepEqual(rowWidths(html), [letterCount(html), letterCount(html)]);
    assert.equal(letterCount(html), 2);
  });

  it("keeps the merged cell when its own column is hidden but another of its block shows", () => {
    const html = withoutColumns(mergedTitle(), (col) => col === 0);
    assert.equal(colspanOf(html, "A1"), "3");
    assert.equal(html.includes(`id="${TABLE_ID}-A2"`), false);
    assert.deepEqual(rowWidths(html), [3, 3]);
  });

  it("takes the merged cell out with the last column of its block", () => {
    const html = withoutColumns(mergedTitle(), () => true);
    assert.equal(html.includes(`id="${TABLE_ID}-A1"`), false);
  });
});

describe("rowsToLeaveOut", () => {
  const block = { top: 2, bottom: 4, left: 0, right: 1 };

  it("draws a hidden row that cuts a block merged across rows, and leaves out the others", () => {
    assert.deepEqual([...rowsToLeaveOut(new Set([0, 3]), [block])], [0]);
  });

  it("leaves a block out whole when every row of it is hidden", () => {
    assert.deepEqual([...rowsToLeaveOut(new Set([2, 3, 4]), [block])], [2, 3, 4]);
  });

  it("is the hidden rows as they are when no block is merged across rows", () => {
    assert.deepEqual([...rowsToLeaveOut(new Set([1, 2]), [{ top: 1, bottom: 1, left: 0, right: 3 }])], [1, 2]);
    assert.deepEqual([...rowsToLeaveOut(new Set(), [block])], []);
  });
});
