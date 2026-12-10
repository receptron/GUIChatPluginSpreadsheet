// The workbook stream given to SheetJS: only the records the import reads, each checked, so that no file can make
// reading it take longer than its size allows. The attacks below assert what SheetJS is given, never the time a read
// took: a file whose work grows past its size is refused before SheetJS sees it, and a record SheetJS would loop over
// is renamed to one it skips.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { biffRecordAt, forEachBiffRecord, type BiffRecord } from "../../src/core/biffRecords.js";
import {
  EXCEL_95_REFUSAL,
  MAX_ARRAY_LOOKUPS,
  MAX_EXTERN_SHEET_RECORDS,
  MAX_CONTINUED_BYTES,
  MAX_SHEET_COLUMN_SPAN,
  readableXlsStream,
  walkProblem,
  type Walk,
} from "../../src/core/xlsStream.js";
import { xlsWorkbookStream } from "../../src/core/xlsImport.js";
import { readBook } from "./xlsxBooks.js";
import { pick, seededRandom, type Random } from "../engine/seededRandom.js";
import { arrayRecord, formulaRecord, plainStream, ptgExp, ptgInt, record, sharedFormulaRecord, streamWithSheetRecords, u16, xlsFile } from "./biffBooks.js";

/** The most array formulas times formula cells a sheet may hold: SheetJS looks each formula cell up in every array
 *  formula its sheet has read. */
const LOOKUP_BOUND = 100_000_000;

/** The import's bounds, stated here as well: the edge tests build their files from the imported values, so moving a
 *  bound would move its test along with it. */
const STATED_BOUNDS = {
  MAX_ARRAY_LOOKUPS: LOOKUP_BOUND,
  MAX_CONTINUED_BYTES: 35_000_000_000,
  MAX_SHEET_COLUMN_SPAN: 257,
  MAX_EXTERN_SHEET_RECORDS: 16,
};

const refusalOf = (stream: Uint8Array): string => {
  const result = readableXlsStream(stream);
  return "refusal" in result ? result.refusal : "";
};

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** What the import gives SheetJS for `stream` in a compound file, or its refusal, in which case SheetJS reads nothing. */
function givenToSheetJs(stream: Uint8Array, others: Record<string, Uint8Array> = {}): { given: Uint8Array } | { refusal: string } {
  try {
    return { given: xlsWorkbookStream(xlsFile(stream, others)).readable };
  } catch (error) {
    return { refusal: messageOf(error) };
  }
}

/** The import's refusal of `stream`, or "" when SheetJS is given it. */
const fileRefusalOf = (stream: Uint8Array): string => {
  const result = givenToSheetJs(stream);
  return "refusal" in result ? result.refusal : "";
};

/** `stream`'s records, in order, CONTINUE records joined to the one before them. */
function recordsOf(stream: Uint8Array): BiffRecord[] {
  const records: BiffRecord[] = [];
  forEachBiffRecord(stream, (each) => records.push(each));
  return records;
}

const recordTypes = (stream: Uint8Array): number[] => recordsOf(stream).map(({ type }) => type);

/** `count` formula cells, each =1, down columns from the 201st. */
const formulaRecords = (count: number): number[] =>
  Array.from({ length: count }, (_, index) => formulaRecord(index % 50000, 200 + Math.floor(index / 50000), ptgInt(1))).flat();

/** `count` array formulas, each =1 over one cell of row 60001. */
const arrayRecords = (count: number): number[] => Array.from({ length: count }, (_, index) => arrayRecord(60000, index % 200, ptgInt(1))).flat();

const BOF = 0x0809;
const ARRAY = 0x0221;
const FORMULA = 0x0006;

/** The formula cells plain.xls's sheet holds already. */
const PLAIN_FORMULAS = recordTypes(plainStream()).filter((type) => type === FORMULA).length;

/** plain.xls's sheet with `arrays` array formulas added, and formula cells added up to `formulas` in all. */
const sheetHolding = (arrays: number, formulas: number): Uint8Array =>
  streamWithSheetRecords([...arrayRecords(arrays), ...formulaRecords(formulas - PLAIN_FORMULAS)]);

/** Array formulas and formula cells of a sheet opened with SheetJS, far inside the bound. */
const SMALL_SHEET = 20;
const BOUND_SEED = Number(process.env["XLS_BOUND_SEED"] ?? 1371);
const BOUND_CASES = 8;
const MOST_SHEETS = 2;
/** Generated sheets hold this many array formulas or more, so that their formula cells near the bound stay few. */
const FEWEST_ARRAYS = 2000;
const ARRAY_SPREAD = 3000;
/** How far a generated sheet's formula cells lie from the most its array formulas allow. */
const OFF_BOUND = [-1, 0, 1, 1];

interface SheetCounts {
  arrays: number;
  formulas: number;
  arraysFirst: boolean;
}

/** A sheet of array formulas and formula cells whose product lies at, just under or just over the bound. */
function generatedSheet(random: Random): SheetCounts {
  const arrays = FEWEST_ARRAYS + Math.floor(random() * ARRAY_SPREAD);
  const formulas = Math.floor(LOOKUP_BOUND / arrays) + pick(random, OFF_BOUND);
  return { arrays, formulas, arraysFirst: pick(random, [true, false]) };
}

const sheetRecords = ({ arrays, formulas, arraysFirst }: SheetCounts): number[] =>
  arraysFirst ? [...arrayRecords(arrays), ...formulaRecords(formulas)] : [...formulaRecords(formulas), ...arrayRecords(arrays)];

/** The most lookups SheetJS can make reading one sheet of `readable`: each formula cell looks through the array formulas
 *  its sheet has read before it, stopping at one that covers the cell. */
function mostSheetLookups(readable: Uint8Array): number {
  const sheet = { arrays: 0, lookups: 0, most: 0 };
  forEachBiffRecord(readable, ({ type }) => {
    if (type === BOF) Object.assign(sheet, { arrays: 0, lookups: 0 });
    if (type === ARRAY) sheet.arrays += 1;
    if (type === FORMULA) sheet.lookups += sheet.arrays;
    sheet.most = Math.max(sheet.most, sheet.lookups);
  });
  return sheet.most;
}

const BLANK = 0x0201;
const CONTINUE = 0x003c;
const MOST_RECORD_BYTES = 0xffff;
/** The pieces of the one long record a workbook at the CONTINUE bound holds, so that each piece's share fits a record. */
const EDGE_PIECES = 600_000;

/** Each record's bytes times its pieces, summed, as the import counts a stream all of whose records it reads. */
const piecedBytesOf = (stream: Uint8Array): number => recordsOf(stream).reduce((total, { body, continues }) => total + body.length * (continues.length + 1), 0);

/** A Blank record of `bytes` zero bytes followed by empty CONTINUE records, `pieces` in all. */
const piecedBlank = (bytes: number, pieces: number): number[] => [
  ...record(
    BLANK,
    Array.from({ length: bytes }, () => 0),
  ),
  ...Array.from({ length: pieces - 1 }, () => record(CONTINUE, [])).flat(),
];

/** Blank records of `bytes` zero bytes in all, none longer than a record holds. */
const blanksOf = (bytes: number): number[] =>
  Array.from({ length: Math.ceil(bytes / MOST_RECORD_BYTES) }, (_, index) =>
    record(
      BLANK,
      Array.from({ length: Math.min(MOST_RECORD_BYTES, bytes - index * MOST_RECORD_BYTES) }, () => 0),
    ),
  ).flat();

const bofOf = (kind: number): number[] => record(0x0809, [...u16(0x0600), ...u16(kind), ...Array.from({ length: 12 }, () => 0)]);

/** A workbook stream of empty globals and one worksheet substream for each of `sheets`, holding its records. */
const workbookOfSheets = (sheets: readonly (readonly number[])[]): Uint8Array =>
  Uint8Array.from([...bofOf(0x0005), ...record(0x000a, []), ...sheets.flatMap((records) => [...bofOf(0x0010), ...records, ...record(0x000a, [])])]);

/** A workbook of one sheet whose records' bytes times pieces come to `total`. */
function workbookOfPiecedBytes(total: number): Uint8Array {
  const left = total - piecedBytesOf(workbookOfSheets([[]]));
  const perPiece = Math.floor(left / EDGE_PIECES);
  return workbookOfSheets([[...piecedBlank(perPiece, EDGE_PIECES), ...blanksOf(left - perPiece * EDGE_PIECES)]]);
}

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

const EMPTY_WALK: Walk = { depth: 0, arrays: 0, formulas: 0, columns: 0, strings: 0, externSheets: 0, continued: 0 };

/** Counts at each bound, and the same counts one past it. */
const BOUND_EDGES: readonly (readonly [Partial<Walk>, Partial<Walk>])[] = [
  [
    { arrays: 1, formulas: STATED_BOUNDS.MAX_ARRAY_LOOKUPS },
    { arrays: 1, formulas: STATED_BOUNDS.MAX_ARRAY_LOOKUPS + 1 },
  ],
  [
    { arrays: STATED_BOUNDS.MAX_ARRAY_LOOKUPS, formulas: 1 },
    { arrays: STATED_BOUNDS.MAX_ARRAY_LOOKUPS + 1, formulas: 1 },
  ],
  [{ externSheets: STATED_BOUNDS.MAX_EXTERN_SHEET_RECORDS }, { externSheets: STATED_BOUNDS.MAX_EXTERN_SHEET_RECORDS + 1 }],
  [{ columns: STATED_BOUNDS.MAX_SHEET_COLUMN_SPAN }, { columns: STATED_BOUNDS.MAX_SHEET_COLUMN_SPAN + 1 }],
  [{ continued: STATED_BOUNDS.MAX_CONTINUED_BYTES }, { continued: STATED_BOUNDS.MAX_CONTINUED_BYTES + 1 }],
  [{ strings: 1 }, { strings: 2 }],
];

describe("readableXlsStream against files built to make SheetJS's reading take too long", () => {
  it("passes counts at each bound and refuses counts one past it", () => {
    BOUND_EDGES.forEach(([at, past]) => {
      assert.equal(walkProblem({ ...EMPTY_WALK, ...at }), null, JSON.stringify(at));
      assert.notEqual(walkProblem({ ...EMPTY_WALK, ...past }), null, JSON.stringify(past));
    });
  });

  it("states the bounds these tests check", () => {
    assert.deepEqual({ MAX_ARRAY_LOOKUPS, MAX_CONTINUED_BYTES, MAX_SHEET_COLUMN_SPAN, MAX_EXTERN_SHEET_RECORDS }, STATED_BOUNDS);
  });

  it("refuses shared formulas referring to each other, which SheetJS would expand without end", () => {
    const depth = 40;
    const chain = Array.from({ length: depth }, (_, level) => [
      ...formulaRecord(level, 5, ptgExp(level, 5)),
      ...sharedFormulaRecord(level, 5, [...ptgExp(level + 1, 5), ...ptgExp(level + 1, 5), 0x03]),
    ]).flat();
    assert.match(fileRefusalOf(streamWithSheetRecords(chain)), /shared formula/);
  });

  it("refuses a sheet whose array formulas times formula cells pass the bound, and gives SheetJS one at it", () => {
    const arrays = 2000;
    const formulasAtBound = LOOKUP_BOUND / arrays;
    assert.match(fileRefusalOf(sheetHolding(arrays, formulasAtBound + 1)), /array formulas and \d+ formula cells take more than/);
    assert.match(fileRefusalOf(sheetHolding(arrays + 1, formulasAtBound)), /array formulas/);
    assert.equal(fileRefusalOf(sheetHolding(arrays, formulasAtBound)), "");
  });

  it("opens a sheet of array formulas and formula cells within the bound", () => {
    const result = givenToSheetJs(streamWithSheetRecords([...arrayRecords(SMALL_SHEET), ...formulaRecords(SMALL_SHEET)]));
    assert.ok("given" in result);
    const sheet = Object.values(readBook(result.given).Sheets)[0] ?? {};
    assert.equal(Object.keys(sheet).filter((address) => sheet[address]?.f === "1").length, SMALL_SHEET);
  });

  it("gives SheetJS a workbook exactly when no sheet's array formulas times formula cells pass the bound, and SheetJS's lookups stay within it", () => {
    const random = seededRandom(BOUND_SEED);
    const workbooks = Array.from({ length: BOUND_CASES }, () => Array.from({ length: 1 + Math.floor(random() * MOST_SHEETS) }, () => generatedSheet(random)));
    const outcomes = workbooks.map((sheets) => {
      const result = readableXlsStream(workbookOfSheets(sheets.map(sheetRecords)));
      const within = sheets.every(({ arrays, formulas }) => arrays * formulas <= LOOKUP_BOUND);
      const label = `seed ${BOUND_SEED}: ${JSON.stringify(sheets)}`;
      assert.equal("readable" in result, within, label);
      if ("readable" in result) assert.ok(mostSheetLookups(result.readable) <= LOOKUP_BOUND, label);
      return within;
    });
    assert.deepEqual(new Set(outcomes), new Set([true, false]), `seed ${BOUND_SEED} generated only one outcome`);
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
    assert.match(fileRefusalOf(withTables(80000)), /sheet reference tables/);
    assert.ok("readable" in readableXlsStream(withTables(MAX_EXTERN_SHEET_RECORDS)));
    assert.match(refusalOf(withTables(MAX_EXTERN_SHEET_RECORDS + 1)), /sheet reference tables/);
  });

  it("refuses a sheet whose column records cover more columns than a sheet has, which SheetJS steps through one by one", () => {
    const columns = (first: number, last: number): number[] => record(0x007d, [...u16(first), ...u16(last), ...u16(2048), ...u16(15), ...u16(0), 0, 0]);
    const wide = Array.from({ length: 200 }, () => columns(0, 0xffff)).flat();
    assert.match(fileRefusalOf(streamWithSheetRecords(wide)), /column records cover more than \d+ columns/);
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
    assert.match(fileRefusalOf(stream), /split into more pieces than a workbook of its size holds/);
  });

  it("gives SheetJS records whose bytes times pieces come to the bound, and refuses one byte more", () => {
    const atBound = workbookOfPiecedBytes(MAX_CONTINUED_BYTES);
    assert.equal(piecedBytesOf(atBound), MAX_CONTINUED_BYTES);
    assert.equal(refusalOf(atBound), "");
    const past = workbookOfPiecedBytes(MAX_CONTINUED_BYTES + 1);
    assert.equal(piecedBytesOf(past), MAX_CONTINUED_BYTES + 1);
    assert.match(refusalOf(past), /split into more pieces than a workbook of its size holds/);
  });

  it("opens a sheet of records SheetJS would loop over until it runs out of memory, since they are not given to it", () => {
    const loops = [
      record(0x00e5, u16(0xffff)), // MergeCells counting more ranges than it holds
      record(0x0092, u16(0xffff)), // Palette counting more colours than it holds
    ];
    const many = Array.from({ length: 20_000 }, (_, index) => loops[index % loops.length]!).flat();
    const result = givenToSheetJs(streamWithSheetRecords(many));
    assert.ok("given" in result);
    const given = recordTypes(result.given);
    assert.ok(!given.includes(0x00e5) && !given.includes(0x0092));
    assert.deepEqual(readBook(result.given).SheetNames, ["Sheet1"]);
  });

  it("opens a workbook whose property stream claims more properties than it holds (SheetJS reading the whole file runs out of memory), since only its workbook stream is read", () => {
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
    const result = givenToSheetJs(plainStream(), { "\u0005SummaryInformation": properties });
    assert.ok("given" in result);
    assert.equal(biffRecordAt(result.given, 0).type, BOF);
    assert.deepEqual(readBook(result.given).SheetNames, ["Sheet1"]);
  });
});
