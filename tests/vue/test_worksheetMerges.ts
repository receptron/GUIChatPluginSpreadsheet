// Merged cells drawn and downloaded (#1102): the table SheetJS renders carries rowspan and colspan with the
// column letters still all there, and the .xlsx file, read back with SheetJS, has the sheet's merges.
// Rerun the generated part with MERGES_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import { withMerges } from "../../src/vue/worksheetMerges.ts";
import { withHeadings } from "../../src/vue/sheetHeadings.ts";
import { workbookForExcel, xlsxBytes } from "../../src/vue/excelDownload.ts";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.ts";
import { blockText, readMerges, type MergeBlock } from "../../src/core/mergedCells.ts";
import type { SpreadsheetSheet } from "../../src/core/types.ts";
import { seededRandom, type Random } from "../engine/seededRandom.ts";

const OPTIONS = { customFunctions: NO_CUSTOM_FUNCTIONS, preferDDMMYYYY: false };

const mergesReadBack = (bytes: Uint8Array | ArrayBuffer, sheet = 0): string[] => {
  const book = XLSX.read(bytes, { type: "array" });
  const worksheet = book.Sheets[book.SheetNames[sheet] ?? ""];
  return (worksheet?.["!merges"] ?? []).map((range) => XLSX.utils.encode_range(range)).toSorted();
};

const unstyledBytes = (sheets: SpreadsheetSheet[]): ArrayBuffer => {
  const written: unknown = XLSX.write(workbookForExcel(sheets, OPTIONS), { type: "array", bookType: "xlsx" });
  if (!(written instanceof ArrayBuffer)) throw new Error("SheetJS wrote no bytes");
  return written;
};

describe("withMerges", () => {
  it("gives the worksheet its merges and grows its range to hold them", () => {
    const worksheet = withMerges(XLSX.utils.aoa_to_sheet([["Title"]]), ["A1:D1", "A2:A3"]);
    assert.equal(worksheet["!ref"], "A1:D3");
    assert.deepEqual(worksheet["!merges"], [XLSX.utils.decode_range("A1:D1"), XLSX.utils.decode_range("A2:A3")]);
    const plain = XLSX.utils.aoa_to_sheet([[1]]);
    assert.equal(withMerges(plain, undefined), plain);
    assert.equal(withMerges(plain, ["A1"]), plain);
  });

  it("draws a merged title with colspan and keeps every column letter", () => {
    const worksheet = withMerges(
      XLSX.utils.aoa_to_sheet([
        ["Title", null, null],
        [1, 2, 3],
        [4, 5, 6],
      ]),
      ["A1:C1", "A2:A3"],
    );
    const html = withHeadings(XLSX.utils.sheet_to_html(worksheet, { id: "spreadsheet-table", editable: false }));
    assert.match(html, /<td colspan="3"[^>]*id="spreadsheet-table-A1"/);
    assert.match(html, /<td rowspan="2"[^>]*id="spreadsheet-table-A2"/);
    assert.equal(html.match(/<th scope="col"/g)?.length, 3);
    assert.doesNotMatch(html, /id="spreadsheet-table-B1"|id="spreadsheet-table-A3"/);
    assert.match(html, /<th scope="row" id="spreadsheet-table-row-3">3<\/th>/);
  });
});

describe("Download to Excel", () => {
  const sheets: SpreadsheetSheet[] = [
    { name: "Report", data: [[{ v: "Title", s: { bold: true } }], [1, 2, 3]], merges: ["A1:C1"] },
    { name: "Data", data: [[1], [2]], merges: ["B1:B2", "C3:D4"] },
  ];

  it("writes each sheet's merges, styled or not", () => {
    assert.deepEqual(mergesReadBack(xlsxBytes(sheets, OPTIONS)), ["A1:C1"]);
    assert.deepEqual(mergesReadBack(xlsxBytes(sheets, OPTIONS), 1), ["B1:B2", "C3:D4"]);
    const plain = sheets.map((sheet) => Object.assign({}, sheet, { data: [[1]] }));
    assert.deepEqual(mergesReadBack(unstyledBytes(plain), 1), ["B1:B2", "C3:D4"]);
  });
});

/** Blocks that do not overlap, laid on a small grid. */
function randomBlocks(random: Random): MergeBlock[] {
  const size = 8;
  const picked: MergeBlock[] = [];
  Array.from({ length: 6 }).forEach(() => {
    const [top, left] = [Math.floor(random() * size), Math.floor(random() * size)];
    const block = { top, left, bottom: top + Math.floor(random() * 3), right: left + Math.floor(random() * 3) };
    const free = picked.every((other) => block.bottom < other.top || other.bottom < block.top || block.right < other.left || other.right < block.left);
    if (free && (block.bottom > block.top || block.right > block.left)) picked.push(block);
  });
  return picked;
}

const baseSeed = Number(process.env["MERGES_SEED"] ?? Date.now() % 1_000_000);

describe(`merges round-trip over generated blocks (seed ${baseSeed})`, () => {
  it("reads back from the downloaded file exactly the merges the sheet lists", () => {
    const random = seededRandom(baseSeed);
    Array.from({ length: 30 }).forEach(() => {
      const merges = randomBlocks(random).map(blockText);
      assert.deepEqual(readMerges(merges).problems, []);
      const sheet: SpreadsheetSheet = { name: "S", data: [[{ v: 1, s: { italic: random() < 0.5 } }]], merges };
      assert.deepEqual(mergesReadBack(xlsxBytes([sheet], OPTIONS)), merges.toSorted(), JSON.stringify(merges));
    });
  });
});
