// The pure rules of the Parquet import: how a column's schema is read, the cell each decoded value makes, how many
// rows a sheet keeps, and the sentence for a reader error. Normal values and the ones a file should never hold.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parquetColumnOf, type ParquetColumnKind } from "../../src/core/parquetColumns.js";
import { hexText, integerValue, nestedJsonText, parquetCell } from "../../src/core/parquetValues.js";
import { keptParquetRows, parquetSheetData } from "../../src/core/parquetSheet.js";
import { parquetProblem } from "../../src/core/parquetProblem.js";
import { parquetFileOf } from "../../src/core/parquetRequest.js";
import { exactTextValue } from "../../src/core/csvCells.js";

const VALUE: ParquetColumnKind = { kind: "value" };
const DATE: ParquetColumnKind = { kind: "date" };
const MS_PER_DAY = 86_400_000;
const text = (value: string): { v: string | number | boolean } | null => {
  const cell = exactTextValue(value);
  return cell === null ? null : { v: cell };
};

describe("parquetColumnOf", () => {
  it("reads dates, times of day in each unit, and zoned timestamps", () => {
    assert.deepEqual(parquetColumnOf({ name: "d", converted_type: "DATE" }).read, DATE);
    assert.deepEqual(parquetColumnOf({ name: "d", logical_type: { type: "DATE" } }).read, DATE);
    assert.deepEqual(parquetColumnOf({ name: "t", converted_type: "TIME_MILLIS" }).read, { kind: "time", unitsPerDay: MS_PER_DAY });
    assert.deepEqual(parquetColumnOf({ name: "t", converted_type: "TIME_MICROS" }).read, { kind: "time", unitsPerDay: MS_PER_DAY * 1000 });
    assert.deepEqual(parquetColumnOf({ name: "t", logical_type: { type: "TIME", unit: "NANOS" } }).read, { kind: "time", unitsPerDay: MS_PER_DAY * 1e6 });
    assert.equal(parquetColumnOf({ name: "z", logical_type: { type: "TIMESTAMP", unit: "MICROS", isAdjustedToUTC: true } }).zoned, true);
    assert.equal(parquetColumnOf({ name: "z", logical_type: { type: "TIMESTAMP", unit: "MICROS", isAdjustedToUTC: false } }).zoned, false);
  });
  it("reads anything else, or a time of an unknown unit, as a value that says what it is", () => {
    assert.deepEqual(parquetColumnOf({ name: "x" }), { name: "x", read: VALUE, zoned: false });
    assert.deepEqual(parquetColumnOf({ name: "t", logical_type: { type: "TIME", unit: "SECONDS" } }).read, VALUE);
    assert.deepEqual(parquetColumnOf({ name: "t", logical_type: { type: "TIME" } }).read, VALUE);
    assert.deepEqual(parquetColumnOf({ name: "s", converted_type: "UTF8", logical_type: { type: "STRING" } }).read, VALUE);
  });
});

describe("integerValue", () => {
  it("is the number when a double writes back the same digits, else the digits", () => {
    assert.equal(integerValue(0n), 0);
    assert.equal(integerValue(-(2n ** 53n)), -(2 ** 53));
    assert.equal(integerValue(2n ** 53n), 2 ** 53);
    assert.equal(integerValue(2n ** 53n + 1n), "9007199254740993");
    assert.equal(integerValue(2n ** 60n), "1152921504606846976");
    assert.equal(integerValue(-(2n ** 63n)), "-9223372036854775808");
    assert.equal(integerValue(10n ** 21n), "1000000000000000000000");
    assert.equal(integerValue(10n ** 20n), 1e20);
  });
});

describe("parquetCell", () => {
  it("keeps numbers and booleans, blanks NaN, and writes infinities as text", () => {
    assert.deepEqual(parquetCell(1.5, VALUE), { v: 1.5 });
    assert.deepEqual(parquetCell(-0, VALUE), { v: -0 });
    assert.deepEqual(parquetCell(false, VALUE), { v: false });
    assert.equal(parquetCell(Number.NaN, VALUE), null);
    assert.deepEqual(parquetCell(Number.POSITIVE_INFINITY, VALUE), text("inf"));
    assert.deepEqual(parquetCell(Number.NEGATIVE_INFINITY, VALUE), text("-inf"));
  });
  it("keeps text as written, and blanks empty text and empty bytes", () => {
    ["007", "=x", "1.5", "TRUE", " a ", "東京"].forEach((value) => assert.deepEqual(parquetCell(value, VALUE), text(value)));
    assert.equal(parquetCell("", VALUE), null);
    assert.equal(parquetCell(new Uint8Array(), VALUE), null);
    assert.deepEqual(parquetCell(Uint8Array.of(0, 255, 16), VALUE), text("00ff10"));
  });
  it("blanks null, undefined, and values no decoded column holds", () => {
    [null, undefined, Symbol("s"), () => 1].forEach((value) => assert.equal(parquetCell(value, VALUE), null));
    assert.equal(parquetCell(new Date(Number.NaN), DATE), null);
  });
  it("gives a date its serial from 1900-03-01, and its ISO text before", () => {
    assert.deepEqual(parquetCell(new Date(Date.UTC(1900, 2, 1)), DATE), { v: 61, f: "yyyy-mm-dd" });
    assert.deepEqual(parquetCell(new Date(Date.UTC(2024, 1, 29)), DATE), { v: 45351, f: "yyyy-mm-dd" });
    assert.deepEqual(parquetCell(new Date(Date.UTC(1900, 1, 28, 23, 59, 59, 999)), DATE), text("1900-02-28"));
    assert.deepEqual(parquetCell(new Date(Date.UTC(1900, 1, 28, 23, 59, 59, 999)), VALUE), text("1900-02-28 23:59:59.999"));
    assert.deepEqual(parquetCell(new Date(Date.UTC(1899, 11, 31, 12)), VALUE), text("1899-12-31 12:00:00"));
    const yearOne = new Date(0);
    yearOne.setUTCFullYear(1, 0, 1);
    assert.deepEqual(parquetCell(yearOne, DATE), text("0001-01-01"));
  });
  it("reads a whole day count in a date column (the DATE logical type alone) by the same date rules", () => {
    const daysTo = (ms: number): number => ms / MS_PER_DAY;
    assert.deepEqual(parquetCell(daysTo(Date.UTC(1900, 2, 1)), DATE), { v: 61, f: "yyyy-mm-dd" });
    assert.deepEqual(parquetCell(daysTo(Date.UTC(2024, 1, 29)), DATE), { v: 45351, f: "yyyy-mm-dd" });
    assert.deepEqual(parquetCell(0, DATE), { v: 25569, f: "yyyy-mm-dd" });
    assert.deepEqual(parquetCell(daysTo(Date.UTC(1900, 1, 28)), DATE), text("1900-02-28"));
    assert.deepEqual(parquetCell(daysTo(Date.UTC(9999, 11, 31)), DATE), { v: 2958465, f: "yyyy-mm-dd" });
    assert.deepEqual(parquetCell(daysTo(Date.UTC(2024, 1, 29)), VALUE), { v: 19782 });
  });
  it("keeps a date column's value that is no whole day count by the value rules", () => {
    assert.deepEqual(parquetCell(1.5, DATE), { v: 1.5 });
    assert.equal(parquetCell(Number.NaN, DATE), null);
    assert.deepEqual(parquetCell(Number.POSITIVE_INFINITY, DATE), text("inf"));
    assert.deepEqual(parquetCell("2024-02-29", DATE), text("2024-02-29"));
    assert.deepEqual(parquetCell(19782n, DATE), { v: 19782 });
  });
  it("gives a timestamp its serial and a time format, to the millisecond", () => {
    assert.deepEqual(parquetCell(new Date(Date.UTC(1970, 0, 1, 12)), VALUE), { v: 25569.5, f: "yyyy-mm-dd h:mm:ss" });
  });
  it("gives a time of day its fraction of a day, from a number or a bigint", () => {
    assert.deepEqual(parquetCell(MS_PER_DAY / 2, { kind: "time", unitsPerDay: MS_PER_DAY }), { v: 0.5, f: "h:mm:ss" });
    assert.deepEqual(parquetCell(21_600_000_000n, { kind: "time", unitsPerDay: MS_PER_DAY * 1000 }), { v: 0.25, f: "h:mm:ss" });
    assert.deepEqual(parquetCell("noon", { kind: "time", unitsPerDay: MS_PER_DAY }), text("noon"));
  });
  it("writes a list, struct or map as JSON text: integers, bytes and dates by the same rules", () => {
    const value = { a: [1n, 2n ** 60n, null], b: Uint8Array.of(1, 2), c: new Date(Date.UTC(2024, 0, 2)), d: [Number.NaN, Number.POSITIVE_INFINITY] };
    const json = '{"a":[1,"1152921504606846976",null],"b":"0102","c":"2024-01-02T00:00:00.000Z","d":[null,null]}';
    assert.equal(nestedJsonText(value), json);
    assert.deepEqual(parquetCell(value, VALUE), text(json));
    assert.deepEqual(parquetCell([], VALUE), text("[]"));
  });
  it("hexText writes every byte as two lowercase digits", () => {
    assert.equal(hexText(Uint8Array.of(0, 1, 15, 16, 171, 255)), "00010f10abff");
    assert.equal(hexText(new Uint8Array()), "");
  });
});

describe("keptParquetRows and parquetSheetData", () => {
  const limits = { cells: 12, rows: 5 };
  it("keeps the records that fit with the header, and every record when they all fit", () => {
    assert.equal(keptParquetRows(100, 3, limits), 3);
    assert.equal(keptParquetRows(100, 1, limits), 4);
    assert.equal(keptParquetRows(2, 3, limits), 2);
    assert.equal(keptParquetRows(0, 3, limits), 0);
    assert.equal(keptParquetRows(10, 0, limits), 4);
    assert.equal(keptParquetRows(10, 12, limits), 0);
  });
  it("refuses columns past the cell limit", () => {
    assert.throws(() => keptParquetRows(1, 13, limits), /^Error: the file has 13 columns; a sheet takes at most 12 cells from Parquet$/);
  });
  it("puts the column names over a row per record, a missing value blank", () => {
    const columns = [parquetColumnOf({ name: "id" }), parquetColumnOf({ name: "007" }), parquetColumnOf({ name: "" })];
    assert.deepEqual(parquetSheetData(columns, [[1, "a"], []]), [
      [{ v: "id" }, text("007"), null],
      [{ v: 1 }, text("a"), null],
      [null, null, null],
    ]);
    assert.deepEqual(parquetSheetData([], []), [[]]);
  });
});

describe("parquetProblem", () => {
  it("names a compression it cannot read, and otherwise gives the reader's words", () => {
    assert.match(parquetProblem("f", new Error("parquet unsupported compression codec: GZIP")), /^parquet\.file "f" is compressed with GZIP, which /);
    assert.equal(
      parquetProblem("f", new Error("parquet file invalid (footer != PAR1)")),
      'parquet.file "f" could not be read as Parquet (parquet file invalid (footer != PAR1))',
    );
    assert.equal(parquetProblem("f", "thrown text"), 'parquet.file "f" could not be read as Parquet (thrown text)');
  });
});

describe("parquetFileOf", () => {
  it("gives the file a sheet's parquet names", () => {
    assert.equal(parquetFileOf({ parquet: { file: "artifacts/a.parquet" } }, "S"), "artifacts/a.parquet");
  });
  it("refuses another source, other keys, and a file that is not a string", () => {
    assert.throws(() => parquetFileOf({ parquet: { file: "a" }, data: [] }, "S"), /^Error: Sheet "S": give one of data, csv, json and parquet$/);
    assert.throws(() => parquetFileOf({ parquet: { file: "a", text: "b" } }, "S"), /parquet takes only file, not text$/);
    [undefined, null, [], "a", { file: 1 }, {}].forEach((parquet) => assert.throws(() => parquetFileOf({ parquet }, "S"), /parquet must be \{"file": /));
  });
});
