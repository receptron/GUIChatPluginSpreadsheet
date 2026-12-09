import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type * as XLSX from "xlsx";
import { EXCEL_ROWS, readSheetLayout } from "../../src/core/sheetLayout.js";
import type { AxisSpan } from "../../src/core/axisSpans.js";
import { rowLayout, sheetFormatXml, defaultRowSpan, withDefaultRow } from "../../src/vue/xlsxDefaultRow.js";
import { excelRowPoints } from "../../src/vue/xlsxSheetLayout.js";
import { seededRandom, type Random } from "../engine/seededRandom.js";

const ORDINARY_POINTS = 15;
const LAST_ROW = EXCEL_ROWS - 1;
const rowsOf = (rows: unknown[]): AxisSpan[] => readSheetLayout({ rows }).layout.rows;

describe("defaultRowSpan", () => {
  it("takes the longest span that sets a height or hides, when it covers more rows than lie outside it", () => {
    const hidden = rowsOf([
      { row: 2, height: 40 },
      { row: "10:1048576", hidden: true },
    ]);
    assert.deepEqual(defaultRowSpan(hidden), { first: 9, last: LAST_ROW, hidden: true });
    assert.deepEqual(defaultRowSpan(rowsOf([{ row: "1:1048576", height: 30 }])), { first: 0, last: LAST_ROW, size: 30 });
    const half = EXCEL_ROWS / 2;
    assert.notEqual(defaultRowSpan(rowsOf([{ row: `${half}:1048576`, hidden: true }])), null);
    assert.equal(defaultRowSpan(rowsOf([{ row: `${half + 1}:1048576`, hidden: true }])), null);
  });

  it("takes a span short of the sheet's end, or with a shown row after it, when it is still most of the sheet", () => {
    assert.deepEqual(defaultRowSpan(rowsOf([{ row: "10:1048575", hidden: true }])), { first: 9, last: LAST_ROW - 1, hidden: true });
    const cut = rowsOf([
      { row: "10:1048576", hidden: true },
      { row: 1048576, hidden: false },
    ]);
    assert.deepEqual(defaultRowSpan(cut), { first: 9, last: LAST_ROW - 1, hidden: true });
  });

  it("is null for no layout, short spans, and a span that only shows its rows", () => {
    assert.equal(defaultRowSpan([]), null);
    assert.equal(
      defaultRowSpan(
        rowsOf([
          { row: "10:400", hidden: true },
          { row: "500:900", height: 30 },
        ]),
      ),
      null,
    );
    assert.equal(defaultRowSpan(rowsOf([{ row: "10:1048576", hidden: false }])), null);
  });
});

describe("rowLayout", () => {
  it("writes the rows after a default span short of the sheet's end as ordinary rows", () => {
    const { rows, defaultRow } = rowLayout(rowsOf([{ row: "3:1048574", height: 40 }]), 1);
    assert.deepEqual(defaultRow, { first: 2, last: LAST_ROW - 2, size: 40 });
    assert.deepEqual([rows[0], rows[1], 2 in rows, rows[LAST_ROW - 1], rows[LAST_ROW]], [{ hpt: 15 }, { hpt: 15 }, false, { hpt: 15 }, { hpt: 15 }]);
    assert.equal(Object.keys(rows).length, 4);
  });

  it("writes the rows above a hidden default one so they show, and its own rows only where the worksheet writes cells", () => {
    const { rows, defaultRow } = rowLayout(
      rowsOf([
        { row: 2, height: 40 },
        { row: "5:1048576", hidden: true },
      ]),
      6,
    );
    assert.deepEqual(defaultRow, { first: 4, last: LAST_ROW, hidden: true });
    assert.deepEqual([...rows], [{}, { hpt: 30 }, {}, {}, { hidden: true }, { hidden: true }]);
  });

  it("gives the rows above a sized default one the ordinary height, keeping their own", () => {
    const { rows } = rowLayout(
      rowsOf([
        { row: 1, hidden: true },
        { row: 2, height: 24 },
        { row: "4:1048576", height: 40 },
      ]),
      2,
    );
    assert.deepEqual([...rows], [{ hidden: true, hpt: ORDINARY_POINTS }, { hpt: 18 }, { hpt: ORDINARY_POINTS }]);
  });

  it("writes every row one by one when no span is the default", () => {
    const { rows, defaultRow } = rowLayout(rowsOf([{ row: "1048570:1048576", hidden: true }]), 1);
    assert.equal(defaultRow, null);
    assert.deepEqual([rows.length, rows[1_048_569], 1_048_568 in rows], [EXCEL_ROWS, { hidden: true }, false]);
  });
});

describe("sheetFormatXml and withDefaultRow", () => {
  it("writes the default row's height, and whether it is set and hidden", () => {
    assert.equal(sheetFormatXml({ first: 0, last: LAST_ROW, hidden: true }), '<sheetFormatPr defaultRowHeight="15" zeroHeight="1"/>');
    assert.equal(sheetFormatXml({ first: 0, last: LAST_ROW, size: 40 }), '<sheetFormatPr defaultRowHeight="30" customHeight="1"/>');
    assert.equal(
      sheetFormatXml({ first: 0, last: LAST_ROW, size: 30, hidden: true }),
      '<sheetFormatPr defaultRowHeight="22.5" customHeight="1" zeroHeight="1"/>',
    );
  });

  it("puts it before the columns or the sheet data, or in place of one written", () => {
    const span: AxisSpan = { first: 3, last: LAST_ROW, hidden: true };
    const format = sheetFormatXml(span);
    assert.equal(withDefaultRow("<sheetViews/><cols><col/></cols><sheetData/>", span), `<sheetViews/>${format}<cols><col/></cols><sheetData/>`);
    assert.equal(withDefaultRow("<sheetViews/><sheetData><row/></sheetData>", span), `<sheetViews/>${format}<sheetData><row/></sheetData>`);
    assert.equal(withDefaultRow('<sheetFormatPr defaultRowHeight="16"/><sheetData/>', span), `${format}<sheetData/>`);
  });

  it("leaves the sheet as it is without a default row, or without a place for one", () => {
    assert.equal(withDefaultRow("<sheetData/>", null), "<sheetData/>");
    assert.equal(withDefaultRow("<worksheet/>", { first: 0, last: LAST_ROW, hidden: true }), "<worksheet/>");
  });
});

/** A row as Excel shows it from what the file writes: its own `<row>`, else the sheet's default row. */
function shownRow(rows: readonly XLSX.RowInfo[], defaultRow: AxisSpan | null, index: number): { hidden: boolean; points: number } {
  const defaultPoints = defaultRow?.size === undefined ? ORDINARY_POINTS : excelRowPoints(defaultRow.size);
  const entry = rows[index];
  if (entry === undefined) return { hidden: defaultRow?.hidden === true, points: defaultPoints };
  return { hidden: entry.hidden === true, points: entry.hpt ?? defaultPoints };
}

/** A row as the layout lays it out. */
function laidOutRow(spans: readonly AxisSpan[], index: number): { hidden: boolean; points: number } {
  const span = spans.find(({ first, last }) => first <= index && index <= last);
  return { hidden: span?.hidden === true, points: span?.size === undefined ? ORDINARY_POINTS : excelRowPoints(span.size) };
}

function generatedEntry(random: Random): Record<string, unknown> {
  const nearEnd = random() < 0.5;
  const first = nearEnd ? EXCEL_ROWS - Math.floor(random() * 90) : 1 + Math.floor(random() * 90);
  const last = random() < 0.6 ? EXCEL_ROWS : Math.min(EXCEL_ROWS, first + Math.floor(random() * 10));
  const parts = Math.floor(random() * 3);
  return {
    row: `${first}:${last}`,
    ...(parts === 1 ? {} : { height: 1 + Math.floor(random() * 80) }),
    ...(parts === 2 ? {} : { hidden: random() < 0.7 }),
  };
}

describe("generated: every row shows in Excel as the layout lays it out", () => {
  it("matches each row near the spans' ends, the used range's end and the sheet's end", () => {
    const seed = 11960;
    const random = seededRandom(seed);
    Array.from({ length: 400 }).forEach((_, round) => {
      const entries = Array.from({ length: 1 + Math.floor(random() * 4) }, () => generatedEntry(random));
      const spans = rowsOf(entries);
      const usedRows = 1 + Math.floor(random() * 100);
      const { rows, defaultRow } = rowLayout(spans, usedRows);
      const edges = [...spans.flatMap(({ first, last }) => [first, last]), usedRows, LAST_ROW, 0];
      const indexes = [...new Set(edges.flatMap((edge) => [edge - 1, edge, edge + 1]))].filter((index) => index >= 0 && index <= LAST_ROW);
      indexes.forEach((index) => {
        const where = `seed ${seed} round ${round} row ${index + 1}, used ${usedRows}: ${JSON.stringify(entries)}`;
        assert.deepEqual(shownRow(rows, defaultRow, index), laidOutRow(spans, index), where);
      });
      const written = Object.keys(rows).length;
      const covered = spans.filter(({ size, hidden }) => size !== undefined || hidden === true).reduce((sum, { first, last }) => sum + last - first + 1, 0);
      assert.ok(written <= covered + usedRows, `seed ${seed} round ${round}: ${written} rows written one by one for ${covered} set`);
    });
  });
});
