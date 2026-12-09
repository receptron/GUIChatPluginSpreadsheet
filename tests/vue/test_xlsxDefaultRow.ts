import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type * as XLSX from "xlsx";
import { EXCEL_ROWS, readSheetLayout } from "../../src/core/sheetLayout.js";
import type { AxisSpan } from "../../src/core/axisSpans.js";
import { rowLayout, sheetFormatXml, defaultRowSpan, withDefaultRow } from "../../src/vue/xlsxDefaultRow.js";
import { excelRowPoints } from "../../src/core/excelUnits.js";
import { seededRandom, type Random } from "../engine/seededRandom.js";
import "../../src/engine/functions/index.js";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.js";
import { xlsxBytes } from "../../src/vue/excelDownload.js";
import { rewrittenPackage } from "../../src/vue/xlsxPackage.js";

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
    const { rows, defaultRow } = rowLayout(rowsOf([{ row: "3:1048574", height: 40 }]));
    assert.deepEqual(defaultRow, { first: 2, last: LAST_ROW - 2, size: 40 });
    assert.deepEqual([rows[0], rows[1], 2 in rows, rows[LAST_ROW - 1], rows[LAST_ROW]], [{ hpt: 15 }, { hpt: 15 }, false, { hpt: 15 }, { hpt: 15 }]);
    assert.equal(Object.keys(rows).length, 4);
  });

  it("writes the rows above a hidden default one so they show, and none of its own", () => {
    const { rows, defaultRow } = rowLayout(
      rowsOf([
        { row: 2, height: 40 },
        { row: "5:1048576", hidden: true },
      ]),
    );
    assert.deepEqual(defaultRow, { first: 4, last: LAST_ROW, hidden: true });
    assert.deepEqual([...rows], [{}, { hpt: 30 }, {}, {}]);
  });

  it("gives the rows above a sized default one the ordinary height, keeping their own", () => {
    const { rows } = rowLayout(
      rowsOf([
        { row: 1, hidden: true },
        { row: 2, height: 24 },
        { row: "4:1048576", height: 40 },
      ]),
    );
    assert.deepEqual([...rows], [{ hidden: true, hpt: ORDINARY_POINTS }, { hpt: 18 }, { hpt: ORDINARY_POINTS }]);
  });

  it("writes every row one by one when no span is the default", () => {
    const { rows, defaultRow } = rowLayout(rowsOf([{ row: "1048570:1048576", hidden: true }]));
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
    assert.equal(withDefaultRow("<sheetViews/><cols><col/></cols><sheetData/>", [span]), `<sheetViews/>${format}<cols><col/></cols><sheetData/>`);
    assert.equal(withDefaultRow("<sheetViews/><sheetData><row/></sheetData>", [span]), `<sheetViews/>${format}<sheetData><row/></sheetData>`);
    assert.equal(withDefaultRow('<sheetFormatPr defaultRowHeight="16"/><sheetData/>', [span]), `${format}<sheetData/>`);
  });

  it("hides each row a hidden default one holds that the worksheet wrote for its cells, and no other", () => {
    const span: AxisSpan = { first: 2, last: LAST_ROW, hidden: true };
    const xml = '<sheetData><row r="2"><c r="A2"/></row><row r="3"><c r="A3"/></row><row r="4" hidden="1"/><row r="1048576"></row></sheetData>';
    assert.equal(
      withDefaultRow(xml, [span]),
      `${sheetFormatXml(span)}<sheetData><row r="2"><c r="A2"/></row><row r="3" hidden="1"><c r="A3"/></row><row r="4" hidden="1"/><row r="1048576" hidden="1"></row></sheetData>`,
    );
    const sized: AxisSpan = { first: 2, last: LAST_ROW, size: 40 };
    assert.equal(withDefaultRow(xml, [sized]), `${sheetFormatXml(sized)}${xml}`);
  });

  it("writes a row outside a sized default one at the ordinary height without customHeight, unless it has a height of its own", () => {
    const spans: AxisSpan[] = [
      { first: 0, last: 0, hidden: true },
      { first: 1, last: 1, size: 20 },
      { first: 3, last: LAST_ROW, size: 40 },
    ];
    const xml =
      '<sheetData><row r="1" hidden="1" ht="15" customHeight="1"/><row r="2" ht="15" customHeight="1"/><row r="3" ht="15" customHeight="1"/><row r="4"><c r="A4"/></row></sheetData>';
    const written =
      '<sheetData><row r="1" hidden="1" ht="15"/><row r="2" ht="15" customHeight="1"/><row r="3" ht="15"/><row r="4"><c r="A4"/></row></sheetData>';
    assert.equal(withDefaultRow(xml, spans), `${sheetFormatXml({ first: 3, last: LAST_ROW, size: 40 })}${written}`);
    const hidden: AxisSpan = { first: 3, last: LAST_ROW, hidden: true };
    const sizedRow = '<sheetData><row r="1" ht="15" customHeight="1"/></sheetData>';
    assert.equal(withDefaultRow(sizedRow, [hidden]), `${sheetFormatXml(hidden)}${sizedRow}`);
  });

  it("leaves the sheet as it is without a default row, or without a place for one", () => {
    assert.equal(withDefaultRow("<sheetData/>", []), "<sheetData/>");
    assert.equal(withDefaultRow("<worksheet/>", [{ first: 0, last: LAST_ROW, hidden: true }]), "<worksheet/>");
  });
});

/** A row as Excel shows it from what the file writes: its own entry, else the sheet's default row (a row written for its cells
 *  inside a hidden default one is marked hidden by withDefaultRow). */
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
  it("matches each row near the spans' ends and the sheet's end", () => {
    const seed = 11960;
    const random = seededRandom(seed);
    Array.from({ length: 400 }).forEach((_, round) => {
      const entries = Array.from({ length: 1 + Math.floor(random() * 4) }, () => generatedEntry(random));
      const spans = rowsOf(entries);
      const { rows, defaultRow } = rowLayout(spans);
      const edges = [...spans.flatMap(({ first, last }) => [first, last]), LAST_ROW, 0];
      const indexes = [...new Set(edges.flatMap((edge) => [edge - 1, edge, edge + 1]))].filter((index) => index >= 0 && index <= LAST_ROW);
      indexes.forEach((index) => {
        const where = `seed ${seed} round ${round} row ${index + 1}: ${JSON.stringify(entries)}`;
        assert.deepEqual(shownRow(rows, defaultRow, index), laidOutRow(spans, index), where);
      });
      const written = Object.keys(rows).length;
      const covered = spans.filter(({ size, hidden }) => size !== undefined || hidden === true).reduce((sum, { first, last }) => sum + last - first + 1, 0);
      assert.ok(written <= covered, `seed ${seed} round ${round}: ${written} rows written one by one for ${covered} set`);
    });
  });
});

describe("the download with a default row", () => {
  const sheetXmlOf = (bytes: Uint8Array): string => {
    const found: string[] = [];
    rewrittenPackage(bytes, (read) => {
      found.push(read("xl/worksheets/sheet1.xml") ?? "");
      return new Map();
    });
    return found[0] ?? "";
  };
  const options = { customFunctions: NO_CUSTOM_FUNCTIONS, preferDDMMYYYY: false };

  it("writes the default row, hides the rows holding cells inside it, and writes no row element per sheet row", () => {
    const data = [[1], [2], [3], [4]];
    const xml = sheetXmlOf(xlsxBytes([{ name: "S", data, rows: [{ row: "3:1048576", hidden: true }] }], options));
    assert.match(xml, /<sheetFormatPr defaultRowHeight="15" zeroHeight="1"\/><sheetData>/);
    assert.match(xml, /<row r="2"><c r="A2"/);
    assert.match(xml, /<row r="3"[^>]* hidden="1">/);
    assert.match(xml, /<row r="4"[^>]* hidden="1">/);
    assert.equal((xml.match(/<row /g) ?? []).length, 4);
  });

  it("writes a lone far cell inside a sized default row without a row element for each row before it", () => {
    const data = Array.from({ length: EXCEL_ROWS }, (_unused, index) => (index === 0 ? [1] : index === EXCEL_ROWS - 1 ? [2] : []));
    const sheet = { name: "S", data, rows: [{ row: "1:1048576", height: 40 }] };
    const xml = sheetXmlOf(xlsxBytes([sheet], options));
    assert.match(xml, /<sheetFormatPr defaultRowHeight="30" customHeight="1"\/>/);
    assert.equal((xml.match(/<row /g) ?? []).length, 2);
  });
});
