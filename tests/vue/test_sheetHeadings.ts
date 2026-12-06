import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import {
  cellAddressFromId,
  cellIdOf,
  columnHeadingIdOf,
  columnIndexFromAttribute,
  rowHeadingIdOf,
  TABLE_ID,
  withHeadings,
} from "../../src/vue/sheetHeadings.js";

type Cell = string | number | boolean | null;

const rendered = (rows: Cell[][]): string => XLSX.utils.sheet_to_html(XLSX.utils.aoa_to_sheet(rows), { id: TABLE_ID, editable: false });

const headText = (html: string): string[] =>
  [...(/<thead>([\s\S]*)<\/thead>/.exec(html)?.[1] ?? "").matchAll(/<th[^>]*>([^<]*)<\/th>/g)].map((match) => match[1] ?? "");
const bodyRows = (html: string): string[] =>
  [...(/<tbody>([\s\S]*)<\/tbody>/.exec(html)?.[1] ?? "").matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map((match) => match[1] ?? "");
const originalRows = (html: string): string[] => [...html.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map((match) => match[1] ?? "");
const ROW_HEADING = /^<th scope="row" id="spreadsheet-table-row-(\d+)">(\d+)<\/th>/;
const cellIds = (rowHtml: string): string[] => [...rowHtml.matchAll(/<td[^>]*id="([^"]+)"/g)].map((match) => match[1] ?? "");

describe("withHeadings on a SheetJS table", () => {
  it("puts the column letters above and a row number before every row", () => {
    const html = withHeadings(
      rendered([
        ["Product", "Jan"],
        ["Widget", 1200, 3],
      ]),
    );
    assert.deepEqual(headText(html), ["", "A", "B", "C"]);
    const rows = bodyRows(html);
    assert.equal(rows.length, 2);
    assert.match(rows[0] ?? "", /^<th scope="row" id="spreadsheet-table-row-1">1<\/th><td/);
    assert.match(rows[1] ?? "", /^<th scope="row" id="spreadsheet-table-row-2">2<\/th><td/);
    assert.ok(html.startsWith(`<table id="${TABLE_ID}"><thead>`));
    assert.ok(html.endsWith("</tbody></table>"));
  });

  it("gives each heading the id the highlight pass looks for", () => {
    const html = withHeadings(rendered([[1, 2]]));
    assert.ok(html.includes(`id="${columnHeadingIdOf(1)}"`));
    assert.ok(html.includes(`id="${rowHeadingIdOf(0)}"`));
  });

  it("keeps every row's cells as SheetJS wrote them, empty rows and escaped text included", () => {
    const original = rendered([["<tr>a</tr>", 1], [], [null, "x & y"]]);
    const rows = bodyRows(withHeadings(original));
    assert.deepEqual(
      rows.map((row) => row.replace(ROW_HEADING, "")),
      originalRows(original),
    );
  });

  it("names columns past Z with two letters", () => {
    const wide: Cell[] = Array.from({ length: 28 }, (_, index) => index);
    assert.deepEqual(headText(withHeadings(rendered([wide]))).slice(-3), ["Z", "AA", "AB"]);
  });

  it("leaves anything that is not a table with rows as it is", () => {
    ["", '<div class="error">Failed to render</div>', `<table id="${TABLE_ID}"></table>`, "<table>"].forEach((html) => assert.equal(withHeadings(html), html));
  });
});

describe("withHeadings, generated sheets", () => {
  const SEED = Number(process.env.SEED ?? Date.now() % 1_000_000);
  const ROUNDS = 200;
  const MAX_ROWS = 8;
  const MAX_COLS = 6;
  const VALUES: Cell[] = [null, 0, -1.5, 42, "", "a", "<td>", "x&y", '"q"', true, false];

  // A small deterministic generator, so a failing seed reproduces.
  const generator = (seed: number) => {
    const state = { value: seed || 1 };
    return (limit: number): number => {
      state.value = (state.value * 1_103_515_245 + 12_345) % 2_147_483_648;
      return state.value % limit;
    };
  };

  it(`every cell's id names its own position (seed ${SEED})`, () => {
    const next = generator(SEED);
    Array.from({ length: ROUNDS }).forEach(() => {
      const rows: Cell[][] = Array.from({ length: 1 + next(MAX_ROWS) }, () =>
        Array.from({ length: next(MAX_COLS + 1) }, () => VALUES[next(VALUES.length)] ?? null),
      );
      const original = rendered(rows);
      const html = withHeadings(original);
      if (originalRows(original).length === 0) {
        assert.equal(html, original);
        return;
      }
      const body = bodyRows(html);
      assert.equal(body.length, originalRows(original).length);
      body.forEach((row, rowIndex) => {
        const heading = ROW_HEADING.exec(row);
        assert.equal(heading?.[2], String(rowIndex + 1));
        cellIds(row).forEach((id, colIndex) => {
          assert.deepEqual(cellAddressFromId(id), { row: rowIndex, col: colIndex });
          assert.equal(cellIdOf({ row: rowIndex, col: colIndex }), id);
        });
      });
      assert.equal(headText(html).length - 1, cellIds(body[0] ?? "").length);
    });
  });
});

describe("cellAddressFromId", () => {
  it("reads a cell's id as its row and column", () => {
    assert.deepEqual(cellAddressFromId("spreadsheet-table-A1"), { row: 0, col: 0 });
    assert.deepEqual(cellAddressFromId("spreadsheet-table-AB12"), { row: 11, col: 27 });
    assert.deepEqual(cellAddressFromId("spreadsheet-table-XFD1048576"), { row: 1048575, col: 16383 });
  });

  it("answers null for a heading, another element, or a malformed address", () => {
    [
      "",
      "spreadsheet-table-",
      "spreadsheet-table-col-A",
      "spreadsheet-table-row-1",
      "spreadsheet-table-A0",
      "spreadsheet-table-A01",
      "spreadsheet-table-a1",
      "spreadsheet-table-1A",
      "other-A1",
      "spreadsheet-table-A1 ",
    ].forEach((id) => assert.equal(cellAddressFromId(id), null, id));
  });

  it("round-trips with cellIdOf", () => {
    [
      { row: 0, col: 0 },
      { row: 9, col: 25 },
      { row: 99, col: 26 },
      { row: 1_048_575, col: 16_383 },
    ].forEach((coord) => assert.deepEqual(cellAddressFromId(cellIdOf(coord)), coord));
  });
});

describe("columnIndexFromAttribute", () => {
  it("reads a whole column index, and nothing else", () => {
    assert.equal(columnIndexFromAttribute("0"), 0);
    assert.equal(columnIndexFromAttribute("27"), 27);
    [null, "", "-1", "1.5", "B", " 1", "1e2"].forEach((attribute) => assert.equal(columnIndexFromAttribute(attribute), null, String(attribute)));
  });
});
