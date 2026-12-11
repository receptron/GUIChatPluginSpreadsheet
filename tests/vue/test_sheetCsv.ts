// The shown sheet as CSV: calculated values as data (dates as ISO dates), formulas on request, and an
// export that imports back to the same values. A failing round trip replays with CSV_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import "../../src/engine/functions/index.js";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.js";
import { DIV_ZERO_ERROR } from "../../src/engine/spreadsheet-errors.js";
import { csvRows, csvValueText } from "../../src/vue/sheetCsv.js";
import { dateSerialFromText } from "../../src/engine/dateText.js";
import { csvFileOf } from "../../src/vue/csvDownload.js";
import { parseCsv } from "../../src/core/csvParse.js";
import { csvSheetData } from "../../src/core/csvCells.js";
import type { SpreadsheetSheet, StorableCell } from "../../src/core/types.js";
import { calculateSheet, normalizeData } from "../../src/engine/index.js";
import { pick, seededRandom, type Random } from "../engine/seededRandom.js";
import { writtenNumber } from "../../src/engine/writtenNumber.js";

/** Limits no CSV here comes near. */
const NO_LIMITS = { cells: Number.POSITIVE_INFINITY, rows: Number.POSITIVE_INFINITY };

const OPTIONS = { customFunctions: NO_CUSTOM_FUNCTIONS, preferDDMMYYYY: false };
const BOM = "\uFEFF";

/** The CSV rows of a one-sheet workbook. */
function rowsOf(data: StorableCell[][], withFormulas = false): string[][] {
  const file = csvFileOf([{ name: "S", data }], 0, "T", { ...OPTIONS, withFormulas });
  assert.ok(file !== null && file.text.startsWith(BOM));
  return parseCsv(file.text, ",").rows;
}

describe("csvValueText", () => {
  it("writes numbers in their shortest exact form, logicals, errors and text", () => {
    assert.equal(csvValueText(0.1 + 0.2, undefined), "0.30000000000000004");
    assert.equal(csvValueText(1e21, undefined), "1e+21");
    assert.equal(csvValueText(1234.5, "$#,##0.00"), "1234.5");
    assert.equal(csvValueText(true, undefined), "TRUE");
    assert.equal(csvValueText(DIV_ZERO_ERROR, undefined), "#DIV/0!");
    assert.equal(csvValueText("a,b", undefined), "a,b");
  });
  it("writes a whole date as the ISO date the engine reads back as that serial", () => {
    const SERIAL_2025_01_15 = 45672;
    assert.equal(csvValueText(SERIAL_2025_01_15, "MM/DD/YYYY"), "2025-01-15");
    assert.equal(csvValueText(SERIAL_2025_01_15, "yyyy-mm-dd h:mm"), "2025-01-15");
  });
  it("writes a date or time with a time part as its number, which reads back exactly", () => {
    const SERIAL_2025_01_15 = 45672;
    assert.equal(csvValueText(SERIAL_2025_01_15 + 0.5, "yyyy-mm-dd"), "45672.5");
    assert.equal(csvValueText(0.75, "h:mm"), "0.75");
    assert.equal(csvValueText(45672.123456, "yyyy-mm-dd h:mm:ss"), "45672.123456");
  });
  it("writes every date serial as text that reads back as that serial", () => {
    const LAST_SERIAL = 80_000;
    const STEP = 7;
    const FRACTIONS = [0, 0.25, 0.123456];
    Array.from({ length: Math.floor(LAST_SERIAL / STEP) }, (_, index) => index * STEP).forEach((day) =>
      FRACTIONS.forEach((fraction) => {
        const text = csvValueText(day + fraction, "yyyy-mm-dd");
        assert.equal(dateSerialFromText(text) ?? Number(text), day + fraction, text);
      }),
    );
  });
  it("is empty for a blank or a value that is not finite", () => {
    assert.equal(csvValueText(undefined, undefined), "");
    assert.equal(csvValueText(Number.NaN, undefined), "");
  });
});

describe("csvRows and csvFileOf", () => {
  it("writes the calculated values of a sheet, rectangular, dates as ISO dates", () => {
    const data: StorableCell[][] = [
      [{ v: "Item" }, { v: "When" }, { v: "Total" }],
      [{ v: "pen, blue" }, { v: "01/15/2025" }, { v: "=2*3", f: "$#,##0.00" }],
      [{ v: 'say "hi"' }],
      [null, { v: "=1/0" }, { v: "=1>0" }],
    ];
    assert.deepEqual(rowsOf(data), [
      ["Item", "When", "Total"],
      ["pen, blue", "2025-01-15", "6"],
      ['say "hi"', "", ""],
      ["", "#DIV/0!", "TRUE"],
    ]);
  });
  it("writes formulas in place of their values when asked, unguarded, guarding the text cells beside them", () => {
    assert.deepEqual(rowsOf([[{ v: 2 }, { v: "=A1*3" }, { v: "-x" }]], true), [["2", "=A1*3", "'-x"]]);
  });
  it("guards text a spreadsheet would run, and never a number", () => {
    assert.deepEqual(rowsOf([[{ v: '=CONCAT("=","HYPERLINK(1)")' }, { v: "@cmd" }, { v: "+A1" }, { v: -5 }, { v: "=-5" }]]), [
      ["'=HYPERLINK(1)", "'@cmd", "'+A1", "-5", "-5"],
    ]);
    // "+81" is entered as the number 81, as every formula already read it (#1184).
    assert.deepEqual(rowsOf([[{ v: "+81" }]]), [["81"]]);
  });
  it("imports a calculated text starting with = back as that text", () => {
    const file = csvFileOf([{ name: "S", data: [[{ v: '=CONCAT("=","A1")' }]] }], 0, "T", { ...OPTIONS, withFormulas: false });
    assert.ok(file !== null);
    const data = csvSheetData(parseCsv(file.text, ",").rows, NO_LIMITS).data;
    const calculated = calculateSheet({ name: "S", data: normalizeData(data) }, [{ name: "S", data: normalizeData(data) }], { skipFormatting: true }).data;
    assert.equal(calculated[0]?.[0], "=A1");
  });
  it("writes the cells a formula spills into", () => {
    assert.deepEqual(rowsOf([[{ v: "=SEQUENCE(2,2)" }]]), [
      ["1", "2"],
      ["3", "4"],
    ]);
  });
  it("names the file after the title and the sheet, and is null past the last sheet", () => {
    const sheets: SpreadsheetSheet[] = [{ name: "Q1 Sales", data: [[1]] }];
    assert.equal(csvFileOf(sheets, 0, "My Report", { ...OPTIONS, withFormulas: false })?.filename, "my_report-q1_sales.csv");
    assert.equal(csvFileOf(sheets, 0, undefined, { ...OPTIONS, withFormulas: false })?.filename, "spreadsheet-q1_sales.csv");
    assert.equal(csvFileOf(sheets, 1, "T", { ...OPTIONS, withFormulas: false }), null);
  });
  it("writes nothing but the mark for an empty sheet", () => {
    assert.deepEqual(csvRows({ stored: [], values: [], shown: [], spills: [], preferDDMMYYYY: false }, false), []);
    assert.equal(csvFileOf([{ name: "S", data: [] }], 0, "T", { ...OPTIONS, withFormulas: false })?.text, BOM);
  });
});

const WORDS = ["alpha", "x, y", 'q"uote', "two\nlines", "007", "東京", " padded ", "", "-", "a\r\nb", "+81", "@home", "-x", "\tx", "\rx", "'=y", "''-", "'abc"];
const NUMBERS = [0, 1, -2.5, 0.1 + 0.2, 1e21, 123456789.125, -1e-7, 42];

/** A stored value that a CSV keeps as itself: a number, a logical, a blank, or text that reads as none of these
 *  (text the guard covers, such as `+81` or `'=y`, included). */
const generatedValue = (random: Random): StorableCell => {
  const kind = random();
  if (kind < 0.4) return { v: pick(random, NUMBERS) * (random() < 0.5 ? 1 : 3) };
  if (kind < 0.5) return { v: random() < 0.5 };
  if (kind < 0.6) return null;
  return { v: pick(random, WORDS) };
};

const imported = (text: string): unknown[][] => csvSheetData(parseCsv(text, ",").rows, NO_LIMITS).data.map((row) => row.map((cell) => cell?.v ?? null));
// A number written as text ("+81") is entered as that number (#1184), and CSV writes a number's value; a code ("007") stays text.
const asStored = (cell: StorableCell): unknown => {
  if (cell === null || typeof cell !== "object" || cell.v === "") return null;
  return typeof cell.v === "string" ? (writtenNumber(cell.v)?.value ?? cell.v) : (cell.v ?? null);
};

const baseSeed = Number(process.env["CSV_SEED"] ?? Date.now() % 1_000_000);
const SHEETS = 200;

describe(`a sheet exported as CSV imports back to the same values (seed ${baseSeed})`, () => {
  it("for generated sheets of numbers, logicals, blanks and text", () => {
    const random = seededRandom(baseSeed);
    Array.from({ length: SHEETS }).forEach((_, index) => {
      const width = 1 + Math.floor(random() * 4);
      const data = Array.from({ length: 1 + Math.floor(random() * 6) }, () => Array.from({ length: width }, () => generatedValue(random)));
      const file = csvFileOf([{ name: "S", data }], 0, "T", { ...OPTIONS, withFormulas: false });
      assert.ok(file !== null);
      const got = imported(file.text);
      const padded = data.map((row, r) => row.map((__, c) => got[r]?.[c] ?? null));
      assert.deepEqual(
        padded,
        data.map((row) => row.map(asStored)),
        `case ${index}: ${JSON.stringify(data)}`,
      );
    });
  });
});
