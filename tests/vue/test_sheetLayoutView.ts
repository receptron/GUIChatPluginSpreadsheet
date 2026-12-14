import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import { layoutRowsToLeaveOut, rowsToLeaveOut, withoutColumns, withRowHeights } from "../../src/vue/sheetLayoutView.js";
import { isHiddenAt, resolvedSpans, type AxisSpan } from "../../src/core/axisSpans.js";
import type { MergeBlock } from "../../src/core/mergedCells.js";
import { seededRandom, type Random } from "../core/seededRandom.js";
import { TABLE_ID, withHeadings } from "../../src/vue/sheetHeadings.js";
import { withoutRows } from "../../src/vue/filterView.js";
import { withRowOrder } from "../../src/vue/sortView.js";
import { headingColumns, withColumnWidths, withResizeHandles, widthsAtDragStart } from "../../src/vue/columnWidths.js";
import { renderedSheet as render } from "./renderedSheet.js";
import { CELL_OPENING, tagAttributes } from "../../src/vue/cellTags.js";

const table = render([
  ["h", "k", "m", "n"],
  ["a", 1, "<b>", 3],
  ["b", null, 5, 6],
]);
const cellIds = (html: string): string[] =>
  [...html.matchAll(CELL_OPENING)].flatMap(([, attributes = ""]) => tagAttributes(attributes).get("id")?.replace(`${TABLE_ID}-`, "") ?? []);

describe("withoutColumns", () => {
  it("takes the hidden columns' cells and letters out, every other cell keeping its id", () => {
    const html = withoutColumns(table, (col) => col === 1 || col === 3);
    assert.deepEqual(headingColumns(html), [0, 2]);
    assert.deepEqual(cellIds(html), ["A1", "C1", "A2", "C2", "A3", "C3"]);
    assert.match(html, /&lt;b&gt;/);
  });

  it("takes out a hidden column's cell whose value breaks lines, and narrows such a cell merged across it", () => {
    const sheet = XLSX.utils.aoa_to_sheet([
      ["a", "one\ntwo", "c"],
      ["merged\nbreak", null, "e"],
    ]);
    sheet["!merges"] = [{ s: { r: 1, c: 0 }, e: { r: 1, c: 1 } }];
    const html = withoutColumns(withHeadings(XLSX.utils.sheet_to_html(sheet, { id: TABLE_ID, editable: false })), (col) => col === 1);
    assert.deepEqual(cellIds(html), ["A1", "C1", "A2", "C2"]);
    assert.ok(html.includes(`<td colspan="1" data-t="s" data-v="merged<br/>break" id="${TABLE_ID}-A2">merged<br/>break</td>`), html);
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
  it("draws each row given a height at that height, after a sort moved it", () => {
    const sorted = withRowOrder(table, [0, 2, 1]);
    const html = withRowHeights(sorted, (row) => (row === 2 ? 40 : undefined));
    assert.equal(
      (html.match(/<tr class="ss-set-row" style="height:40px;--ss-row-room:27px;--ss-row-inner:28px"><th scope="row" id="spreadsheet-table-row-3"/g) ?? [])
        .length,
      1,
    );
    assert.equal((html.match(/<tr class="ss-set-row"/g) ?? []).length, 1);
  });

  it("marks a row given a height below what its cells need, so its cells give way (rowFit.ts)", () => {
    const html = withRowHeights(table, (row) => (row === 1 ? 12 : undefined));
    assert.match(
      html,
      /<tr class="ss-set-row ss-short-row" style="height:12px;--ss-row-pad:0px;--ss-row-line:11px;--ss-row-room:11px;--ss-row-inner:12px"><th scope="row" id="spreadsheet-table-row-2"/,
    );
  });

  it("bounds the content of a row given a height, and of no other row (rowBound.ts)", () => {
    const html = withRowHeights(table, (row) => (row === 1 ? 40 : undefined));
    const rows = html.split("</tr>");
    const boundIn = (row: string): number => (row.match(/<div class="ss-row-bound">/g) ?? []).length;
    assert.deepEqual(rows.map(boundIn), [0, 0, 4, 0, 0]);
    assert.match(html, /id="spreadsheet-table-C2"[^>]*><div class="ss-row-bound">&lt;b&gt;<\/div><\/td>/);
    assert.equal(html.replace(/<div class="ss-row-bound">|<\/div>/g, "").replace(/<tr class="[^"]*" style="[^"]*">/g, "<tr>"), table);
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

const hide = (first: number, last: number): AxisSpan => ({ first, last, hidden: true });

/** The rule as it read the calculated rows alone, which holds wherever no block reaches past them. */
const calculatedRowsRule = (spans: readonly AxisSpan[], valueRows: number, blocks: readonly MergeBlock[]): ReadonlySet<number> =>
  rowsToLeaveOut(new Set(Array.from({ length: valueRows }, (_, row) => row).filter((row) => isHiddenAt(spans, row))), blocks);

const rowBlock = (top: number, bottom: number): MergeBlock => ({ top, left: 0, bottom, right: 0 });

const ascending = (rows: ReadonlySet<number>): number[] => [...rows].toSorted((a, b) => a - b);

const generated = (random: Random) => {
  const below = (limit: number): number => Math.floor(random() * limit);
  const valueRows = below(12);
  // The layout reader hands the View resolved, disjoint spans (sheetLayout.ts).
  const spans = resolvedSpans(
    Array.from({ length: below(4) }, (): AxisSpan => {
      const first = below(14);
      return { first, last: first + below(4), hidden: random() < 0.8 };
    }),
  );
  const blocks = Array.from({ length: valueRows === 0 ? 0 : below(3) }, (): MergeBlock => {
    const top = below(valueRows);
    return rowBlock(top, Math.min(top + below(3), valueRows - 1));
  });
  return { valueRows, spans, blocks };
};

describe("layoutRowsToLeaveOut", () => {
  it("leaves out a wholly hidden merged block that reaches past the calculated rows", () => {
    assert.deepEqual(ascending(layoutRowsToLeaveOut([hide(0, 2)], 1, [rowBlock(0, 2)])), [0, 1, 2]);
  });

  it("keeps such a block whole while one of its rows shows", () => {
    assert.deepEqual(ascending(layoutRowsToLeaveOut([hide(0, 1)], 1, [rowBlock(0, 2)])), []);
  });

  it("leaves out only drawn rows: a span past the drawn rows hides nothing more", () => {
    assert.deepEqual(ascending(layoutRowsToLeaveOut([hide(2, 1_048_575)], 4, [])), [2, 3]);
    assert.deepEqual(ascending(layoutRowsToLeaveOut([hide(5, 9)], 4, [rowBlock(0, 6)])), []);
    assert.deepEqual(ascending(layoutRowsToLeaveOut([hide(4, 9)], 4, [rowBlock(4, 6)])), [4, 5, 6]);
  });

  it("leaves out nothing without hidden rows, rows or spans", () => {
    assert.deepEqual(ascending(layoutRowsToLeaveOut([], 5, [rowBlock(0, 3)])), []);
    assert.deepEqual(
      ascending(
        layoutRowsToLeaveOut(
          [
            { first: 0, last: 4, size: 30 },
            { first: 1, last: 1, hidden: false },
          ],
          5,
          [],
        ),
      ),
      [],
    );
    assert.deepEqual(ascending(layoutRowsToLeaveOut([hide(0, 3)], 0, [])), []);
  });

  it("agrees with the calculated-rows rule wherever no merged block reaches past the calculated rows", () => {
    const SEED = 1101;
    const CASES = 2000;
    const random = seededRandom(SEED);
    Array.from({ length: CASES }, () => generated(random)).forEach(({ valueRows, spans, blocks }, index) =>
      assert.deepEqual(
        ascending(layoutRowsToLeaveOut(spans, valueRows, blocks)),
        ascending(calculatedRowsRule(spans, valueRows, blocks)),
        `seed ${SEED} case ${index}`,
      ),
    );
  });
});
