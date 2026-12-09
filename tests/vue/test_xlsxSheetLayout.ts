import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import "../../src/engine/functions/index.js";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.js";
import { workbookForExcel, xlsxBytes } from "../../src/vue/excelDownload.js";
import { rewrittenPackage } from "../../src/vue/xlsxPackage.js";
import { columnInfos, excelColumnWidth, excelRowPoints, paneXml, rowInfos, withFrozenPane } from "../../src/vue/xlsxSheetLayout.js";
import { readSheetLayout } from "../../src/core/sheetLayout.js";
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

  it("give each column and row in the used range what the layout sets, leaving the others as holes", () => {
    const cols = columnInfos(layout.columns, 5);
    assert.equal(cols.length, 5);
    assert.deepEqual(
      [0, 1, 2, 3, 4].map((col) => (col in cols ? cols[col] : "hole")),
      ["hole", { width: excelColumnWidth(140) }, "hole", { hidden: true }, { hidden: true }],
    );
    const rows = rowInfos(layout.rows, 3);
    assert.deepEqual(
      [0, 1, 2].map((row) => (row in rows ? rows[row] : "hole")),
      ["hole", { hpt: 22.5, hidden: true }, "hole"],
    );
  });

  it("is empty for no layout", () => {
    assert.deepEqual(columnInfos([], 5), []);
    assert.deepEqual(rowInfos([], 5), []);
  });
});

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

  it("keeps each width, height and hidden flag within the used range, as SheetJS reads them back", () => {
    const cols = read.Sheets["S"]?.["!cols"] ?? [];
    assert.equal(Math.round((cols[0]?.width ?? 0) * DIGIT_WIDTH_PX), 160);
    assert.equal(cols[3]?.hidden, true);
    assert.equal(cols.length, 4);
    const rows = read.Sheets["S"]?.["!rows"] ?? [];
    assert.equal(Math.round((rows[0]?.hpt ?? 0) * PX_PER_POINT), 32);
    assert.equal(rows[2]?.hidden, true);
    assert.equal(rows.length <= 4, true);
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
