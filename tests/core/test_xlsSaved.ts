// Ground truth: .xls files LibreOffice wrote. Excel-saved workbooks (fixtures/xlsx, from IronCalc) saved again by
// LibreOffice as .xls must open and recalculate to what the .xlsx itself does, and workbooks LibreOffice built with
// one feature each must open with that feature named among those not kept.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as XLSX from "xlsx";
import type { ToolContext } from "gui-chat-protocol";
import { executeSpreadsheet } from "../../src/core/plugin.js";
import { xlsWorkbookStream } from "../../src/core/xlsImport.js";
import { workbookImport, type StoredXlsxWorkbook } from "../../src/core/xlsxWorkbook.js";
import { bytesFiles, calculatedCells, filesContext, readBook } from "./xlsxBooks.js";

const XLS = new URL("./fixtures/xls/", import.meta.url);
const XLSX_FIXTURES = new URL("./fixtures/xlsx/", import.meta.url);
// The workbooks LibreOffice saves as .xls without changing a formula; others it rewrites (a whole-row reference
// past Excel 97's rows, a function Excel 97 lacks), and its own .xlsx of the .xls agrees with this reader there.
const CONVERTED = ["arithmetic", "CONCATENATE", "DATE", "DAY", "escape_strings", "quotes", "XLOOKUP"];

const bytesOf = (url: URL): Uint8Array => new Uint8Array(readFileSync(url));

/** An .xls file read as the import reads it. */
const xlsBook = (bytes: Uint8Array): StoredXlsxWorkbook => readBook(xlsWorkbookStream(bytes).readable);

const withoutMerges = (book: StoredXlsxWorkbook): StoredXlsxWorkbook => ({
  ...book,
  Sheets: Object.fromEntries(
    Object.entries(book.Sheets).map(([name, sheet]) => [name, Object.fromEntries(Object.entries(sheet).filter(([key]) => key !== "!merges"))]),
  ),
});

describe("Excel workbooks LibreOffice saved as .xls", () => {
  CONVERTED.forEach((name) =>
    it(`${name}.xls recalculates to what ${name}.xlsx does`, () => {
      const fromXls = calculatedCells(xlsBook(bytesOf(new URL(`${name}.xls`, XLS))));
      const fromXlsx = calculatedCells(readBook(bytesOf(new URL(`${name}.xlsx`, XLSX_FIXTURES))));
      const differing = [...fromXlsx].filter(([place, value]) => fromXls.get(place) !== value).map(([place]) => place);
      assert.ok(fromXlsx.size > 0, name);
      assert.deepEqual(differing, []);
    }),
  );

  // The MergeCells record is not passed on, so merged cells, which the .xls import does not keep, are left out of both.
  it("reads what SheetJS reads from the whole file, though only the records the import needs reach it", () => {
    [...CONVERTED, "features", "hidden", "pivot", "chart", "merged"].forEach((name) => {
      const bytes = bytesOf(new URL(`${name}.xls`, XLS));
      assert.deepEqual(workbookImport(xlsBook(bytes)), workbookImport(withoutMerges(readBook(bytes))), name);
    });
  });
});

const encode = (text: string): Uint8Array => new TextEncoder().encode(text);

const open = async (file: string, bytes: Uint8Array): Promise<string> => {
  const context: ToolContext = filesContext(bytesFiles({ [file]: bytes }));
  return (await executeSpreadsheet(context, { title: "Book", xlsx: { file: `artifacts/${file}` } })).message;
};

// Each workbook LibreOffice built holds the numbers and formula of plain.xls and one feature more.
const FEATURES: readonly [string, string][] = [
  ["merged", "merged cells"],
  ["note", "comments and notes"],
  ["condfmt", "conditional formatting"],
  ["validation", "data validation"],
  ["protect", "sheet protection"],
  ["chart", "charts"],
  ["image", "images"],
  ["shape", "shapes and form controls"],
  ["pivot", "pivot tables"],
  ["external", "links to other workbooks"],
];

describe("executeSpreadsheet with xlsx: opening an Excel 97–2003 (.xls) file", () => {
  it("opens the workbook's sheets with their formulas, and names none left behind from a plain one", async () => {
    const message = await open("plain.xls", bytesOf(new URL("plain.xls", XLS)));
    assert.match(message, /Opened artifacts\/plain\.xls: 1 sheet, "Sheet1" \(1 row, 2 columns, 1 formula\)/);
    assert.doesNotMatch(message, /Not kept from the file/);
  });

  FEATURES.forEach(([name, feature]) =>
    it(`names ${feature} among what ${name}.xls held that is not kept`, async () => {
      const message = await open(`${name}.xls`, bytesOf(new URL(`${name}.xls`, XLS)));
      assert.match(message, new RegExp(`Not kept from the file: [^.]*\\b${feature}\\b`));
    }),
  );

  it("names every feature a workbook holds, in the order the .xlsx list has", async () => {
    const message = await open("features.xls", bytesOf(new URL("features.xls", XLS)));
    assert.match(
      message,
      /Not kept from the file: charts, images, comments and notes, links to other workbooks, merged cells, conditional formatting, data validation, sheet protection\./,
    );
  });

  it("names macros when the compound file holds a VBA project", async () => {
    const container = XLSX.CFB.read(bytesOf(new URL("plain.xls", XLS)), { type: "array" });
    XLSX.CFB.utils.cfb_add(container, "_VBA_PROJECT_CUR/VBA/dir", Uint8Array.from([1, 2, 3]));
    const withMacros = new Uint8Array(XLSX.CFB.write(container, { type: "array" }));
    assert.match(await open("macros.xls", withMacros), /Not kept from the file: macros\./);
  });

  it("shows a sheet the file hides, and says so", async () => {
    const message = await open("hidden.xls", bytesOf(new URL("hidden.xls", XLS)));
    assert.match(message, /Sheets hidden in Excel stay hidden, and a download writes them hidden; the card still shows them: "Secret"\./);
  });

  it("refuses a web page, an XML spreadsheet or a zip package saved as .xls, and a file that is no compound file", async () => {
    const xlsx = bytesOf(new URL("arithmetic.xlsx", XLSX_FIXTURES));
    await assert.rejects(
      open("page.xls", encode("﻿  <html><body><table></table></body></html>")),
      /artifacts\/page\.xls is not an \.xls workbook: it is a web page or XML file/,
    );
    await assert.rejects(open("data.xls", encode('<?xml version="1.0"?><Workbook/>')), /is not an \.xls workbook: it is a web page or XML file/);
    await assert.rejects(open("renamed.xls", xlsx), /is not an \.xls workbook: it is a zip package, as an \.xlsx or \.ods is/);
    await assert.rejects(open("text.xls", encode("a,b\n1,2\n")), /is not an \.xls workbook: it is not an OLE compound file/);
  });

  it("refuses a compound file with no workbook stream, and one saved by Excel 95", async () => {
    const container = XLSX.CFB.utils.cfb_new();
    XLSX.CFB.utils.cfb_add(container, "Book", Uint8Array.from([9, 8, 8, 0, 0, 5, 5, 0, 0, 0, 0, 0]));
    const excel95 = new Uint8Array(XLSX.CFB.write(container, { type: "array" }));
    const empty = new Uint8Array(XLSX.CFB.write(XLSX.CFB.utils.cfb_new(), { type: "array" }));
    await assert.rejects(open("old.xls", excel95), /artifacts\/old\.xls could not be read as an \.xls workbook: it was saved by Excel 95 or earlier/);
    await assert.rejects(open("empty.xls", empty), /could not be read as an \.xls workbook: it has no workbook stream/);
  });
});
