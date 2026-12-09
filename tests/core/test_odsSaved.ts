// Ground truth: .ods files LibreOffice wrote. Excel-saved workbooks (fixtures/xlsx, from IronCalc) saved again by
// LibreOffice as .ods must open and recalculate to what the .xlsx itself does; generated formulas saved as .ods
// must read back as the formulas LibreOffice writes when it saves the same workbook as .xlsx.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as XLSX from "xlsx";
import { checkedOdsTables, openedOds } from "../../src/core/odsImport.js";
import { odsTables } from "../../src/core/odsContent.js";
import { excelFormulaOfOds } from "../../src/core/odsFormula.js";
import { zipParts } from "../../src/core/zipParts.js";
import { workbookImport, type StoredXlsxWorkbook } from "../../src/core/xlsxWorkbook.js";
import { toEngineSheet } from "../../src/core/engineSheets.js";
import { calculateSheet, type SheetData } from "../../src/engine/index.js";
import { readBook } from "./xlsxBooks.js";

const ODS = new URL("./fixtures/ods/", import.meta.url);
const XLSX_FIXTURES = new URL("./fixtures/xlsx/", import.meta.url);
const CONVERTED = [
  "arithmetic",
  "CONCATENATE",
  "DATE",
  "DAY",
  "defined_names",
  "escape_strings",
  "INDIRECT",
  "quotes",
  "simple_functions",
  "spill_operator",
  "TEXTBEFORE_TEXTAFTER",
  "XLOOKUP",
];

const bytesOf = (url: URL): Uint8Array => new Uint8Array(readFileSync(url));

/** An .ods file read as the import reads it. */
function odsBook(bytes: Uint8Array): StoredXlsxWorkbook {
  const parts = zipParts(XLSX.CFB.read(bytes, { type: "array" }));
  return openedOds(readBook(bytes), parts, checkedOdsTables(parts)).workbook;
}

/** Every calculated cell of `book`, by sheet and place, as JSON. */
function calculated(book: StoredXlsxWorkbook): Map<string, string> {
  const engineSheets: SheetData[] = workbookImport(book).sheets.map(toEngineSheet);
  return new Map(
    engineSheets.flatMap((sheet) =>
      calculateSheet(sheet, engineSheets, { skipFormatting: true }).data.flatMap((row, rowIndex) =>
        row.map((value, col): [string, string] => [`${sheet.name}!${rowIndex}:${col}`, JSON.stringify(value)]),
      ),
    ),
  );
}

describe("Excel workbooks LibreOffice saved as .ods", () => {
  CONVERTED.forEach((name) =>
    it(`${name}.ods recalculates to what ${name}.xlsx does`, () => {
      const fromOds = calculated(odsBook(bytesOf(new URL(`${name}.ods`, ODS))));
      const fromXlsx = calculated(readBook(bytesOf(new URL(`${name}.xlsx`, XLSX_FIXTURES))));
      const differing = [...fromXlsx].filter(([place, value]) => fromOds.get(place) !== value).map(([place]) => place);
      assert.ok(fromXlsx.size > 0, name);
      assert.deepEqual(differing, []);
    }),
  );
});

// LibreOffice writes `~` for a union in .xlsx, keeps a one-cell range as one cell, and puts each range's corners in order.
const COLUMN_BASE = 26;
const columnNumber = (letters: string): number => [...letters].reduce((total, letter) => total * COLUMN_BASE + letter.charCodeAt(0) - "@".charCodeAt(0), 0);
const ordered = (first: [string, string], last: [string, string], before: boolean): string[] => (before ? [...first, ...last] : [...last, ...first]);

function inOrder(range: string): string {
  const match = /^(\$?)([A-Z]+)(\$?)(\d+):(\$?)([A-Z]+)(\$?)(\d+)$/.exec(range);
  if (match === null) return range;
  const [, colMark1 = "", col1 = "", rowMark1 = "", row1 = "", colMark2 = "", col2 = "", rowMark2 = "", row2 = ""] = match;
  const [firstCol, firstColMark, lastCol, lastColMark] = ordered([col1, colMark1], [col2, colMark2], columnNumber(col1) <= columnNumber(col2));
  const [firstRow, firstRowMark, lastRow, lastRowMark] = ordered([row1, rowMark1], [row2, rowMark2], Number(row1) <= Number(row2));
  const merged = `${firstColMark}${firstCol}${firstRowMark}${firstRow}:${lastColMark}${lastCol}${lastRowMark}${lastRow}`;
  const [start, end] = merged.split(":");
  return start === end ? (start ?? merged) : merged;
}

const normalized = (formula: string): string =>
  formula
    .replaceAll("~", ",")
    .toUpperCase()
    .replace(/\$?[A-Z]+\$?\d+:\$?[A-Z]+\$?\d+/g, inOrder);

describe("generated formulas LibreOffice saved as .ods and as .xlsx", () => {
  it("each formula reads back as LibreOffice's own .xlsx writes it", () => {
    const tables = odsTables(zipParts(XLSX.CFB.read(bytesOf(new URL("generated-formulas.ods", ODS)), { type: "array" })).partText("content.xml"));
    const xlsx = readBook(bytesOf(new URL("generated-formulas.xlsx", ODS)));
    const formulas = tables.flatMap((table) =>
      table.cells.flatMap((block) => (block.formula === undefined ? [] : [{ table: table.name, block, formula: block.formula }])),
    );
    assert.ok(formulas.length > 0);
    formulas.forEach(({ table, block, formula }) => {
      const written = xlsx.Sheets[table]?.[XLSX.utils.encode_cell({ r: block.row, c: block.col })]?.f ?? "";
      assert.equal(normalized(excelFormulaOfOds(formula) ?? ""), normalized(written), formula);
    });
  });
});
