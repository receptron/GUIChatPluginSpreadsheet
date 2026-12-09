// The sheet layout in the Excel download, opened again (#1197): over generated workbooks, the column widths, row heights,
// hidden spans (past the used range too), default rows and frozen panes read back lay the sheet out as written; a file
// with hidden rows and columns only opens with the same ones SheetJS reads; a file without layout opens without one.
// Rerun with XLSX_LAYOUT_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import "../../src/engine/functions/index.js";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.js";
import { xlsxBytes } from "../../src/vue/excelDownload.js";
import { openedWorkbook } from "../../src/core/xlsxImport.js";
import { workbookImport } from "../../src/core/xlsxWorkbook.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";
import { bytesFiles, readBook } from "../core/xlsxBooks.js";
import { seededRandom, type Random } from "../engine/seededRandom.js";
import { layoutSheet, shownLayout, type LayoutKinds } from "./layoutWorkbooks.js";

const OPTIONS = { customFunctions: NO_CUSTOM_FUNCTIONS, preferDDMMYYYY: false };
const SEED = Number(process.env["XLSX_LAYOUT_SEED"] ?? Date.now() % 1_000_000);
const WORKBOOKS = 40;
const FULL: LayoutKinds = { sizes: true, toEnd: true, freeze: true };
const HIDDEN_ONLY: LayoutKinds = { sizes: false, toEnd: false, freeze: false };
const LAYOUT_KEYS = new Set(["columns", "rows", "freeze"]);
const plain = ({ name, data }: SpreadsheetSheet): SpreadsheetSheet => ({ name, data });

interface Reopened {
  sheets: SpreadsheetSheet[];
  bytes: Uint8Array;
  back: SpreadsheetSheet[];
}

const generatedBook = (random: Random, kinds: LayoutKinds): SpreadsheetSheet[] =>
  Array.from({ length: 1 + Math.floor(random() * 2) }, (_, index) => layoutSheet(random, `S${index + 1}`, kinds));

async function opened(bytes: Uint8Array): Promise<SpreadsheetSheet[]> {
  return (await openedWorkbook({ file: "artifacts/book.xlsx" }, bytesFiles({ "book.xlsx": bytes }))).sheets;
}

/** `count` generated books from `seed`, each with its bytes and the sheets the download opens to again. */
async function reopened(seed: number, count: number, kinds: LayoutKinds, keep = (sheet: SpreadsheetSheet): SpreadsheetSheet => sheet): Promise<Reopened[]> {
  const random = seededRandom(seed);
  const books = Array.from({ length: count }, () => generatedBook(random, kinds).map(keep));
  return Promise.all(
    books.map(async (sheets) => {
      const bytes = xlsxBytes(sheets, OPTIONS);
      return { sheets, bytes, back: await opened(bytes) };
    }),
  );
}

describe("the sheet layout in the Excel download, opened again", () => {
  it("reads every generated layout back as it was written", async () => {
    (await reopened(SEED, WORKBOOKS, FULL)).forEach(({ sheets, back }, round) => {
      sheets.forEach((sheet, index) => {
        const written = JSON.stringify({ columns: sheet.columns, rows: sheet.rows, freeze: sheet.freeze });
        assert.deepEqual(shownLayout(back[index] ?? sheet), shownLayout(sheet), `XLSX_LAYOUT_SEED=${SEED} round ${round} sheet ${sheet.name}: ${written}`);
      });
    });
  });

  it("reads hidden rows and columns as SheetJS does when the file sets nothing else", async () => {
    (await reopened(SEED + 1, WORKBOOKS, HIDDEN_ONLY)).forEach(({ bytes, back }, round) => {
      const bySheetJs = workbookImport(readBook(bytes)).sheets.map(shownLayout);
      assert.deepEqual(back.map(shownLayout), bySheetJs, `XLSX_LAYOUT_SEED=${SEED} round ${round}`);
    });
  });

  it("opens a file without layout without columns, rows or freeze", async () => {
    (await reopened(SEED + 2, WORKBOOKS, HIDDEN_ONLY, plain)).forEach(({ back }, round) => {
      const keys = back.flatMap((sheet) => Object.keys(sheet).filter((key) => LAYOUT_KEYS.has(key)));
      assert.deepEqual(keys, [], `XLSX_LAYOUT_SEED=${SEED} round ${round}`);
    });
  });
});
