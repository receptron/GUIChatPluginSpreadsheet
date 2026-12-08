import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import { withoutColumns, withRowHeights } from "../../src/vue/sheetLayoutView.js";
import { withoutRows } from "../../src/vue/filterView.js";
import { withRowOrder } from "../../src/vue/sortView.js";
import { headingColumns, withColumnWidths, withResizeHandles, widthsAtDragStart } from "../../src/vue/columnWidths.js";
import { TABLE_ID, withHeadings } from "../../src/vue/sheetHeadings.js";

const render = (values: unknown[][]): string => withHeadings(XLSX.utils.sheet_to_html(XLSX.utils.aoa_to_sheet(values), { id: TABLE_ID, editable: false }));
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
