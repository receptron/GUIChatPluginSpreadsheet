// The workbook stream given to SheetJS: only the records the import reads, each checked, so that no file can make
// reading it take longer than its size allows. `node:test`'s timeout cannot stop synchronous code, so the attacks
// below assert the time they took.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { forEachBiffRecord } from "../../src/core/biffRecords.js";
import { EXCEL_95_REFUSAL, MAX_ARRAY_LOOKUPS, MAX_EXTERN_SHEET_RECORDS, MAX_CONTINUED_BYTES, readableXlsStream } from "../../src/core/xlsStream.js";
import { xlsWorkbookStream } from "../../src/core/xlsImport.js";
import { readBook } from "./xlsxBooks.js";
import { arrayRecord, formulaRecord, plainStream, ptgExp, ptgInt, record, sharedFormulaRecord, streamWithSheetRecords, u16, xlsFile } from "./biffBooks.js";

/** Reading one of these attacks without the checks takes from seconds to forever; with them, far less than this. */
const ELAPSED_LIMIT_MS = 3000;

const refusalOf = (stream: Uint8Array): string => {
  const result = readableXlsStream(stream);
  return "refusal" in result ? result.refusal : "";
};

/** Opens `stream` as the import does, from its compound file to SheetJS's cells, and how long that took. */
function timedOpen(stream: Uint8Array): { outcome: string; elapsed_ms: number } {
  const started = performance.now();
  let outcome = "opened";
  try {
    readBook(xlsWorkbookStream(xlsFile(stream)).readable);
  } catch (error) {
    outcome = error instanceof Error ? error.message : String(error);
  }
  return { outcome, elapsed_ms: performance.now() - started };
}

/** `count` formula cells, each =1, down columns from the 201st. */
const formulaRecords = (count: number): number[] =>
  Array.from({ length: count }, (_, index) => formulaRecord(index % 50000, 200 + Math.floor(index / 50000), ptgInt(1))).flat();

const bofOf = (kind: number): number[] => record(0x0809, [...u16(0x0600), ...u16(kind), ...Array.from({ length: 12 }, () => 0)]);

/** A workbook stream of empty globals and one worksheet substream for each of `sheets`, holding its records. */
const workbookOfSheets = (sheets: readonly (readonly number[])[]): Uint8Array =>
  Uint8Array.from([...bofOf(0x0005), ...record(0x000a, []), ...sheets.flatMap((records) => [...bofOf(0x0010), ...records, ...record(0x000a, [])])]);

describe("readableXlsStream: the records SheetJS is given", () => {
  it("keeps the records the import reads and renames every other, at the same offsets", () => {
    const stream = plainStream();
    const result = readableXlsStream(stream);
    assert.ok("readable" in result);
    assert.equal(result.readable.length, stream.length);
    const original: number[] = [];
    forEachBiffRecord(stream, (each) => original.push(each.type));
    const given: number[] = [];
    forEachBiffRecord(result.readable, (each) => given.push(each.type));
    assert.equal(given.length, original.length);
    assert.ok(given.includes(0x0060) && given.includes(0x0809) && given.includes(0x0006));
    given.forEach((type, index) => assert.ok(type === original[index] || type === 0x0060));
    assert.ok(original.some((type) => type === 0x00e0) && given.includes(0x00e0));
  });

  it("renames a dropped record's CONTINUE records with it", () => {
    const note = record(0x001c, [0, 0, 0, 0]);
    const stream = streamWithSheetRecords([...record(0x00e5, u16(0)), ...record(0x003c, [1, 2]), ...note]);
    const result = readableXlsStream(stream);
    assert.ok("readable" in result);
    const types: number[] = [];
    forEachBiffRecord(result.readable, (each) => types.push(each.type, ...each.continues.map(() => -1)));
    assert.ok(!types.includes(0x00e5) && !types.includes(0x001c) && !types.includes(0x003c));
  });

  it("refuses a stream that does not start with an Excel 97 workbook's BOF", () => {
    assert.match(refusalOf(new Uint8Array()), /does not start with a BOF record/);
    assert.match(refusalOf(Uint8Array.from(record(0x000a, []))), /does not start with a BOF record/);
    assert.equal(refusalOf(Uint8Array.from(record(0x0809, [0, 5, 5, 0]))), EXCEL_95_REFUSAL);
    assert.equal(refusalOf(Uint8Array.from(record(0x0809, [0, 6, 0x10, 0]))), EXCEL_95_REFUSAL);
  });

  it("refuses a password-protected workbook and a second shared string table", () => {
    assert.match(refusalOf(streamWithSheetRecords(record(0x002f, [0, 0]))), /password-protected/);
    const sst = record(0x00fc, [0, 0, 0, 0, 0, 0, 0, 0]);
    assert.match(refusalOf(streamWithSheetRecords([...sst, ...sst])), /more than one shared string table/);
  });

  it("refuses a record the import reads whose string, count or formula runs past it", () => {
    assert.match(refusalOf(streamWithSheetRecords(record(0x0204, [0, 0, 0, 0, 0, 0, ...u16(9), 0, 0x61]))), /a string longer than its record/);
    assert.match(refusalOf(streamWithSheetRecords(record(0x0017, [1]))), /shorter than its fields/);
    assert.match(refusalOf(streamWithSheetRecords(formulaRecord(5, 5, [0x19, 0x04, ...u16(0x7fff)]))), /CHOOSE table is longer than its record/);
    assert.match(refusalOf(streamWithSheetRecords(formulaRecord(5, 5, [0x26, 0, 0, 0, 0, 0, 0], u16(0x7fff)))), /reference list is longer than its record/);
  });

  it("refuses a shared-formula reference anywhere but first in a cell formula", () => {
    assert.match(refusalOf(streamWithSheetRecords(sharedFormulaRecord(5, 5, ptgExp(6, 5)))), /referring to a shared formula where Excel writes none/);
    assert.match(refusalOf(streamWithSheetRecords(formulaRecord(5, 5, [...ptgInt(1), ...ptgExp(6, 5)]))), /shared formula/);
    const shared = [...formulaRecord(5, 5, ptgExp(5, 5)), ...sharedFormulaRecord(5, 5, [...ptgInt(1), ...ptgInt(2), 0x03])];
    assert.ok("readable" in readableXlsStream(streamWithSheetRecords(shared)));
  });
});

describe("readableXlsStream against files built to make SheetJS's reading take too long", () => {
  it("refuses shared formulas referring to each other, which SheetJS would expand without end", () => {
    const depth = 40;
    const chain = Array.from({ length: depth }, (_, level) => [
      ...formulaRecord(level, 5, ptgExp(level, 5)),
      ...sharedFormulaRecord(level, 5, [...ptgExp(level + 1, 5), ...ptgExp(level + 1, 5), 0x03]),
    ]).flat();
    const { outcome, elapsed_ms } = timedOpen(streamWithSheetRecords(chain));
    assert.match(outcome, /shared formula/);
    assert.ok(elapsed_ms < ELAPSED_LIMIT_MS, `${elapsed_ms} ms`);
  });

  it("refuses a sheet whose array formulas times formula cells pass the limit, and opens one within it", () => {
    const arrays = 2000;
    const formulas = Math.floor(MAX_ARRAY_LOOKUPS / arrays) + 1;
    const arrayRecords = Array.from({ length: arrays }, (_, index) => arrayRecord(60000, index % 200, ptgInt(1))).flat();
    const refused = timedOpen(streamWithSheetRecords([...arrayRecords, ...formulaRecords(formulas)]));
    assert.match(refused.outcome, /array formulas and \d+ formula cells take more than/);
    assert.ok(refused.elapsed_ms < ELAPSED_LIMIT_MS, `${refused.elapsed_ms} ms`);
    const opened = timedOpen(streamWithSheetRecords([...arrayRecords, ...formulaRecords(formulas - 2)]));
    assert.equal(opened.outcome, "opened");
    assert.ok(opened.elapsed_ms < ELAPSED_LIMIT_MS, `${opened.elapsed_ms} ms`);
  });

  it("counts array formulas and formula cells per sheet, as SheetJS scans each sheet's own arrays", () => {
    const side = Math.floor(Math.sqrt(MAX_ARRAY_LOOKUPS));
    const sheetBof = record(0x0809, [...u16(0x0600), ...u16(0x0010), ...Array.from({ length: 12 }, () => 0)]);
    const sheet = [
      ...sheetBof,
      ...Array.from({ length: side }, (_, index) => arrayRecord(60000, index % 200, ptgInt(1))).flat(),
      ...formulaRecords(side),
      ...record(0x000a, []),
    ];
    const globals = [...record(0x0809, [...u16(0x0600), ...u16(0x0005), ...Array.from({ length: 12 }, () => 0)]), ...record(0x000a, [])];
    assert.ok("readable" in readableXlsStream(Uint8Array.from([...globals, ...sheet, ...sheet])));
    assert.match(refusalOf(Uint8Array.from([...globals, ...sheet.slice(0, -4), ...sheet.slice(sheetBof.length)])), /array formulas/);
  });

  it("refuses a workbook of many sheet reference tables, each of which SheetJS copies everything read so far at", () => {
    const externSheet = record(0x0017, [...u16(1), ...u16(0), ...u16(0), ...u16(0)]);
    const withTables = (count: number): Uint8Array =>
      Uint8Array.from([
        ...bofOf(0x0005),
        ...Array.from({ length: count }, () => externSheet).flat(),
        ...record(0x000a, []),
        ...bofOf(0x0010),
        ...record(0x000a, []),
      ]);
    const { outcome, elapsed_ms } = timedOpen(withTables(80000));
    assert.match(outcome, /sheet reference tables/);
    assert.ok(elapsed_ms < ELAPSED_LIMIT_MS, `${elapsed_ms} ms`);
    assert.ok("readable" in readableXlsStream(withTables(MAX_EXTERN_SHEET_RECORDS)));
    assert.match(refusalOf(withTables(MAX_EXTERN_SHEET_RECORDS + 1)), /sheet reference tables/);
  });

  it("refuses a sheet whose column records cover more columns than a sheet has, which SheetJS steps through one by one", () => {
    const columns = (first: number, last: number): number[] => record(0x007d, [...u16(first), ...u16(last), ...u16(2048), ...u16(15), ...u16(0), 0, 0]);
    const wide = Array.from({ length: 200 }, () => columns(0, 0xffff)).flat();
    const { outcome, elapsed_ms } = timedOpen(streamWithSheetRecords(wide));
    assert.match(outcome, /column records cover more than \d+ columns/);
    assert.ok(elapsed_ms < ELAPSED_LIMIT_MS, `${elapsed_ms} ms`);
    assert.ok("readable" in readableXlsStream(workbookOfSheets([[...columns(0, 9), ...columns(10, 0x100), ...columns(5, 2)], columns(0, 0x100)])));
    assert.match(refusalOf(workbookOfSheets([[...columns(0, 0x100), ...columns(0, 0)]])), /column records/);
  });

  it("refuses records split into more pieces than a workbook of the largest size holds", () => {
    const pieces = 100_000;
    const continued = new Uint8Array(pieces * 14);
    continued.forEach((_, index) => (continued[index] = index % 14 < 4 ? [0x3c, 0, 10, 0][index % 14]! : 0));
    const head = record(
      0x0203,
      Array.from({ length: 14 }, () => 0),
    );
    const stream = streamWithSheetRecords([...head, ...continued]);
    assert.ok((14 + pieces * 10) * (pieces + 1) > MAX_CONTINUED_BYTES);
    const { outcome, elapsed_ms } = timedOpen(stream);
    assert.match(outcome, /split into more pieces than a workbook of its size holds/);
    assert.ok(elapsed_ms < ELAPSED_LIMIT_MS, `${elapsed_ms} ms`);
  });

  it("opens fast a sheet of records SheetJS would loop over until it runs out of memory, since they are not given to it", () => {
    const loops = [
      record(0x00e5, u16(0xffff)), // MergeCells counting more ranges than it holds
      record(0x0092, u16(0xffff)), // Palette counting more colours than it holds
    ];
    const many = Array.from({ length: 20_000 }, (_, index) => loops[index % loops.length]!).flat();
    const { outcome, elapsed_ms } = timedOpen(streamWithSheetRecords(many));
    assert.equal(outcome, "opened");
    assert.ok(elapsed_ms < ELAPSED_LIMIT_MS, `${elapsed_ms} ms`);
  });

  it("opens fast a workbook whose property stream claims more properties than it holds (SheetJS reading the whole file runs out of memory), since only its workbook stream is read", () => {
    const properties = Uint8Array.from([
      0xfe,
      0xff,
      0,
      0,
      6,
      2,
      0,
      0,
      ...Array.from({ length: 16 }, () => 0),
      1,
      0,
      0,
      0,
      ...Array.from({ length: 16 }, () => 0),
      48,
      0,
      0,
      0,
      16,
      0,
      0,
      0,
      0xff,
      0xff,
      0xff,
      0x7f,
    ]);
    const started = performance.now();
    const workbook = readBook(xlsWorkbookStream(xlsFile(plainStream(), { "\u0005SummaryInformation": properties })).readable);
    assert.deepEqual(workbook.SheetNames, ["Sheet1"]);
    assert.ok(performance.now() - started < ELAPSED_LIMIT_MS);
  });
});
