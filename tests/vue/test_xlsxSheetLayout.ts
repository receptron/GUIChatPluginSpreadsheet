import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import "../../src/engine/functions/index.js";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.js";
import { workbookForExcel, xlsxBytes } from "../../src/vue/excelDownload.js";
import { rewrittenPackage } from "../../src/vue/xlsxPackage.js";
import { columnInfos, paneXml, rowInfos, withFrozenPane } from "../../src/vue/xlsxSheetLayout.js";
import { excelColumnWidth, excelRowPoints } from "../../src/core/excelUnits.js";
import { readSheetLayout } from "../../src/core/sheetLayout.js";
import { workbookImport } from "../../src/core/xlsxWorkbook.js";
import { readBook } from "../core/xlsxBooks.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";
import { seededRandom } from "../engine/seededRandom.js";

const OPTIONS = { customFunctions: NO_CUSTOM_FUNCTIONS, preferDDMMYYYY: false };
// Excel's pixels from a stored width and points, as Excel draws them at 100%.
const DIGIT_WIDTH_PX = 7;
const PX_PER_POINT = 4 / 3;

const sheetXml = (bytes: Uint8Array, index = 1): string => {
  const found: string[] = [];
  rewrittenPackage(bytes, (read) => {
    found.push(read(`xl/worksheets/sheet${index}.xml`) ?? "");
    return new Map();
  });
  return found[0] ?? "";
};

describe("paneXml and withFrozenPane", () => {
  it("writes the split, the first cell that scrolls and the pane that does, as Excel writes a frozen pane", () => {
    assert.equal(paneXml({ rows: 1, columns: 2 }), '<pane xSplit="2" ySplit="1" topLeftCell="C2" activePane="bottomRight" state="frozen"/>');
    assert.equal(paneXml({ rows: 3, columns: 0 }), '<pane ySplit="3" topLeftCell="A4" activePane="bottomLeft" state="frozen"/>');
    assert.equal(paneXml({ rows: 0, columns: 1 }), '<pane xSplit="1" topLeftCell="B1" activePane="topRight" state="frozen"/>');
    assert.equal(paneXml({ rows: 0, columns: 0 }), "");
  });

  it("puts the pane first in the sheet view, whether SheetJS wrote it empty or not", () => {
    const pane = { rows: 1, columns: 0 };
    assert.equal(
      withFrozenPane('<sheetViews><sheetView workbookViewId="0"/></sheetViews>', pane),
      `<sheetViews><sheetView workbookViewId="0">${paneXml(pane)}</sheetView></sheetViews>`,
    );
    assert.equal(
      withFrozenPane('<sheetView workbookViewId="0"><selection/></sheetView>', pane),
      `<sheetView workbookViewId="0">${paneXml(pane)}<selection/></sheetView>`,
    );
    assert.equal(withFrozenPane("<worksheet/>", pane), "<worksheet/>");
    assert.equal(withFrozenPane('<sheetView workbookViewId="0"/>', { rows: 0, columns: 0 }), '<sheetView workbookViewId="0"/>');
  });
});

describe("columnInfos and rowInfos", () => {
  const { layout } = readSheetLayout({
    columns: [
      { column: "B", width: 140 },
      { column: "D:Z", hidden: true },
    ],
    rows: [{ row: 2, height: 30, hidden: true }],
  });

  it("give each column and row the layout sets what it sets, leaving the others as holes", () => {
    const cols = columnInfos(layout.columns);
    assert.equal(cols.length, 26);
    assert.deepEqual(
      [0, 1, 2, 3, 25].map((col) => (col in cols ? cols[col] : "hole")),
      ["hole", { width: excelColumnWidth(140) }, "hole", { hidden: true }, { hidden: true }],
    );
    const rows = rowInfos(layout.rows);
    assert.deepEqual(
      [0, 1].map((row) => (row in rows ? rows[row] : "hole")),
      ["hole", { hpt: 22.5, hidden: true }],
    );
    assert.equal(rows.length, 2);
  });

  it("reach the sheet's last row and column, a fresh entry at each", () => {
    const { layout: far } = readSheetLayout({ columns: [{ column: "XFD", hidden: true }], rows: [{ row: "1048570:1048576", height: 20 }] });
    const [cols, rows] = [columnInfos(far.columns), rowInfos(far.rows)];
    assert.deepEqual([cols.length, cols[16_383], 16_382 in cols], [16_384, { hidden: true }, false]);
    assert.deepEqual([rows.length, rows[1_048_575], rows[1_048_568]], [1_048_576, { hpt: 15 }, undefined]);
    assert.notEqual(rows[1_048_575], rows[1_048_574]);
  });

  it("is empty for no layout", () => {
    assert.deepEqual(columnInfos([]), []);
    assert.deepEqual(rowInfos([]), []);
  });
});

describe("generated: an entry at every index a span covers, and only there", () => {
  it("matches each index to the span covering it, a span that only shows its rows writing none", () => {
    const seed = 1196;
    const random = seededRandom(seed);
    Array.from({ length: 300 }).forEach((_, round) => {
      const entries = Array.from({ length: Math.floor(random() * 5) }, () => generatedRowEntry(random));
      const { layout } = readSheetLayout({ rows: entries });
      const rows = rowInfos(layout.rows);
      const stored = layout.rows.filter(({ size, hidden }) => size !== undefined || hidden === true);
      const last = Math.max(0, ...stored.map((span) => span.last + 1));
      assert.equal(rows.length, last, `seed ${seed} round ${round}`);
      Array.from({ length: last + 2 }, (_unused, index) => index).forEach((index) => {
        const span = stored.find(({ first, last: end }) => first <= index && index <= end);
        const expected = span && { ...(span.size === undefined ? {} : { hpt: excelRowPoints(span.size) }), ...(span.hidden ? { hidden: true } : {}) };
        assert.deepEqual(index in rows ? rows[index] : undefined, expected, `seed ${seed} round ${round} row ${index + 1}: ${JSON.stringify(entries)}`);
      });
    });
  });
});

/** A `rows` entry over a short span somewhere in the first rows, setting a height, a hidden flag or both. */
function generatedRowEntry(random: () => number): Record<string, unknown> {
  const [first, length] = [1 + Math.floor(random() * 60), Math.floor(random() * 8)];
  const parts = Math.floor(random() * 3);
  return {
    row: `${first}:${first + length}`,
    ...(parts === 1 ? {} : { height: 1 + Math.floor(random() * 80) }),
    ...(parts === 2 ? {} : { hidden: random() < 0.5 }),
  };
}

describe("the download's layout, read back", () => {
  const sheets: SpreadsheetSheet[] = [
    {
      name: "S",
      data: [
        ["Item", "Q1", "Q2", "Key"],
        ["a", 1, 2, "x"],
        ["b", 3, 4, "y"],
        ["Total", "=SUBTOTAL(109,B2:B3)", "=SUBTOTAL(9,C2:C3)", ""],
      ],
      columns: [
        { column: "A", width: 160 },
        { column: "D", hidden: true },
        { column: "Q", hidden: true },
      ],
      rows: [
        { row: 3, hidden: true },
        { row: 1, height: 32 },
        { row: 40, hidden: true },
      ],
      freeze: { rows: 1, columns: 1 },
    },
    { name: "Plain", data: [[1]] },
  ];
  const bytes = xlsxBytes(sheets, OPTIONS);
  const read = XLSX.read(bytes, { type: "array", cellStyles: true });

  it("keeps each width, height and hidden flag, past the used range too, as SheetJS reads them back", () => {
    const cols = read.Sheets["S"]?.["!cols"] ?? [];
    assert.equal(Math.round((cols[0]?.width ?? 0) * DIGIT_WIDTH_PX), 160);
    assert.deepEqual([cols[3]?.hidden, cols[16]?.hidden, cols[15]?.hidden], [true, true, undefined]);
    const rows = read.Sheets["S"]?.["!rows"] ?? [];
    assert.equal(Math.round((rows[0]?.hpt ?? 0) * PX_PER_POINT), 32);
    assert.deepEqual([rows[2]?.hidden, rows[39]?.hidden, rows[38]?.hidden], [true, true, undefined]);
  });

  it("hides the column and row past the used range again when the file is opened", () => {
    const opened = workbookImport(readBook(bytes)).sheets.find(({ name }) => name === "S");
    assert.deepEqual(opened?.columns, [
      { column: "D", hidden: true },
      { column: "Q", hidden: true },
    ]);
    assert.deepEqual(opened?.rows, [
      { row: "3", hidden: true },
      { row: "40", hidden: true },
    ]);
  });

  it("writes the frozen pane only on the sheet that freezes one", () => {
    assert.match(
      sheetXml(bytes, 1),
      /<sheetView workbookViewId="0"><pane xSplit="1" ySplit="1" topLeftCell="B2" activePane="bottomRight" state="frozen"\/><\/sheetView>/,
    );
    assert.doesNotMatch(sheetXml(bytes, 2), /<pane/);
  });

  it("writes the totals as calculated over the rows shown", () => {
    assert.equal(read.Sheets["S"]?.["B4"]?.v, 1);
    assert.equal(read.Sheets["S"]?.["C4"]?.v, 6);
  });

  it("leaves a workbook without layout as SheetJS writes it", () => {
    const plain = workbookForExcel([{ name: "Plain", data: [[1]] }], OPTIONS).Sheets["Plain"];
    assert.equal(plain?.["!cols"], undefined);
    assert.equal(plain?.["!rows"], undefined);
  });
});

describe("generated: every width and height comes back as the pixels written", () => {
  it("rounds each stored width and height back to its pixels", () => {
    const seed = 3101;
    const random = seededRandom(seed);
    Array.from({ length: 500 }).forEach(() => {
      const px = 1 + Math.floor(random() * 1789);
      assert.equal(Math.round(excelColumnWidth(px) * DIGIT_WIDTH_PX), px, `seed ${seed}: width ${px}`);
      assert.equal(Math.round(excelRowPoints(Math.min(px, 545)) * PX_PER_POINT), Math.min(px, 545), `seed ${seed}: height ${px}`);
    });
  });
});
