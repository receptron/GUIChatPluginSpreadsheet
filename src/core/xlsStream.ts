// The BIFF8 workbook stream of an .xls made safe for SheetJS to read. SheetJS trusts the counts in a record and
// loops over them past its end, so only the records the import needs are given to it, each checked first; every
// other record is renamed to a kind SheetJS skips, which keeps the offsets the sheets are found by. Pure.

import { biffRecordAt, type BiffRecord } from "./biffRecords";
import { externalBookFits, formulaFits, holds, labelFits, longStringFits, nameFits, richLabelFits, shortStringFits, type RecordCheck } from "./xlsRecordChecks";

export type XlsStream = { readable: Uint8Array } | { refusal: string };

export const EXCEL_95_REFUSAL = "it was saved by Excel 95 or earlier; only Excel 97 and later workbooks open";

const BOF = 0x0809;
const EOF = 0x000a;
const SST = 0x00fc;
const EXTERN_SHEET = 0x0017;
// A cell formula: SheetJS reads the kinds of Excel 3 and 4 the same way, and some writers still use them.
const FORMULAS: readonly number[] = [0x0006, 0x0206, 0x0406];
const cellFormulaFits = formulaFits(20, true, true);
const ARRAY = 0x0221;
const FILE_PASS = 0x002f;
const COLUMN_INFO = 0x007d;
// A ColInfo record's first and last column ([MS-XLS] 2.4.53).
const LAST_COLUMN = 2;
// A kind SheetJS knows and skips (Template), so renaming a record to it leaves no trace.
const SKIPPED = 0x0060;
const BIFF8 = 0x0600;
const WORKBOOK_GLOBALS = 0x0005;
const HEADER_BYTES = 4;
const BYTE_BITS = 8;
const BYTE_MASK = 0xff;

// The records the import reads, and what each must pass. SheetJS joins CONTINUE records to the record before them.
const KEPT: ReadonlyMap<number, RecordCheck | null> = new Map<number, RecordCheck | null>([
  [BOF, null],
  [EOF, null],
  [0x0085, shortStringFits(6)], // BoundSheet8: a sheet's name, kind and visibility
  [SST, null],
  [0x00e0, null], // XF
  [0x041e, longStringFits(2)], // Format
  [0x0031, shortStringFits(14)], // Font
  [0x0022, null], // Date1904
  [0x0042, null], // CodePage
  [0x0018, nameFits], // Lbl: a defined name
  [0x01ae, externalBookFits], // SupBook
  [EXTERN_SHEET, holds(2)],
  [0x0023, shortStringFits(6)], // ExternName: an add-in function's name
  [0x0200, null], // Dimensions
  [0x0208, null], // Row
  [COLUMN_INFO, null],
  [0x0203, null], // Number
  [0x027e, null], // RK
  [0x00bd, null], // MulRk
  [0x00fd, null], // LabelSst
  [0x0204, labelFits], // Label
  [0x00d6, richLabelFits], // RString
  [0x0205, null], // BoolErr
  ...FORMULAS.map((type): [number, RecordCheck] => [type, cellFormulaFits]),
  [0x0207, longStringFits(0)], // String: a formula's text result
  [ARRAY, formulaFits(12, false, true)],
  [0x04bc, formulaFits(8, false, false)], // ShrFmla
  [0x0201, null], // Blank
  [0x00be, null], // MulBlank
]);

/** The most array formulas times formula cells a sheet may hold: SheetJS looks each formula cell up in every
 *  array formula of its sheet. */
export const MAX_ARRAY_LOOKUPS = 100_000_000;
/** The most a workbook's records may come to, each record's bytes times its CONTINUE records (and one): SheetJS
 *  looks each character of a string up among its record's CONTINUE boundaries. A 16 MB stream of the largest
 *  records Excel writes comes to about this much. */
export const MAX_CONTINUED_BYTES = 35_000_000_000;
/** The most columns a sheet's ColInfo records may cover together: SheetJS steps through every column of each
 *  one. Excel 97's 256 columns, and the one past them Excel writes to cover the rest of a row. */
export const MAX_SHEET_COLUMN_SPAN = 257;
/** The most ExternSheet records a workbook may hold: SheetJS copies every sheet reference read so far at each one.
 *  Excel writes one, continued when it is long. */
export const MAX_EXTERN_SHEET_RECORDS = 16;

/** What the walk over a workbook stream has counted so far: its substream depth and what makes SheetJS's work grow. */
export interface Walk {
  depth: number;
  arrays: number;
  formulas: number;
  columns: number;
  strings: number;
  externSheets: number;
  continued: number;
}

const wordAt = (bytes: Uint8Array, at: number): number => (bytes[at] ?? 0) | ((bytes[at + 1] ?? 0) << BYTE_BITS);

/** Why the stream does not start as an Excel 97 or later workbook, or null when it does. */
function versionProblem(stream: Uint8Array): string | null {
  const first = biffRecordAt(stream, 0);
  if (stream.length < HEADER_BYTES || first.type !== BOF) return "its workbook stream does not start with a BOF record";
  if (wordAt(first.body, 0) !== BIFF8 || wordAt(first.body, 2) !== WORKBOOK_GLOBALS) return EXCEL_95_REFUSAL;
  return null;
}

/** The columns a ColInfo record covers, first to last (none when the last is before the first). */
const columnSpan = (body: Uint8Array): number => Math.max(0, wordAt(body, LAST_COLUMN) - wordAt(body, 0) + 1);

/** Counts the record into the walk: substreams, and what makes SheetJS's work grow faster than the file. */
function counted(walk: Walk, record: BiffRecord): void {
  if (record.type === BOF && walk.depth === 0) Object.assign(walk, { arrays: 0, formulas: 0, columns: 0 });
  if (record.type === COLUMN_INFO) walk.columns += columnSpan(record.body);
  if (record.type === BOF) walk.depth += 1;
  if (record.type === EOF) walk.depth = Math.max(0, walk.depth - 1);
  if (record.type === ARRAY) walk.arrays += 1;
  if (FORMULAS.includes(record.type)) walk.formulas += 1;
  if (record.type === SST) walk.strings += 1;
  if (record.type === EXTERN_SHEET) walk.externSheets += 1;
  walk.continued += record.body.length * (record.continues.length + 1);
}

/** Why the walk so far makes SheetJS's work too large, or null. */
export function walkProblem(walk: Walk): string | null {
  if (walk.strings > 1) return "it has more than one shared string table";
  if (walk.externSheets > MAX_EXTERN_SHEET_RECORDS) return `it has more than ${MAX_EXTERN_SHEET_RECORDS} sheet reference tables`;
  if (walk.arrays * walk.formulas > MAX_ARRAY_LOOKUPS)
    return `a sheet's ${walk.arrays} array formulas and ${walk.formulas} formula cells take more than ${MAX_ARRAY_LOOKUPS} lookups to read`;
  if (walk.columns > MAX_SHEET_COLUMN_SPAN) return `a sheet's column records cover more than ${MAX_SHEET_COLUMN_SPAN} columns`;
  if (walk.continued > MAX_CONTINUED_BYTES) return "its records are split into more pieces than a workbook of its size holds";
  return null;
}

/** Why a record the import reads cannot be given to SheetJS, or null. */
function recordProblem(record: BiffRecord): string | null {
  if (record.type === FILE_PASS) return "it is password-protected";
  const check = KEPT.get(record.type);
  return check ? check(record.body) : null;
}

/** Renames the record at `offset` to one SheetJS skips. */
function skipped(out: Uint8Array, offset: number): void {
  out[offset] = SKIPPED & BYTE_MASK;
  out[offset + 1] = SKIPPED >> BYTE_BITS;
}

/** The stream with only the records the import reads left for SheetJS, or why it cannot be read. */
export function readableXlsStream(stream: Uint8Array): XlsStream {
  const version = versionProblem(stream);
  if (version !== null) return { refusal: version };
  const out = Uint8Array.from(stream);
  const walk: Walk = { depth: 0, arrays: 0, formulas: 0, columns: 0, strings: 0, externSheets: 0, continued: 0 };
  let offset = 0;
  while (offset + HEADER_BYTES <= stream.length) {
    const record = biffRecordAt(stream, offset);
    const kept = KEPT.has(record.type);
    if (kept) counted(walk, record);
    const problem = recordProblem(record) ?? (kept ? walkProblem(walk) : null);
    if (problem !== null) return { refusal: problem };
    if (!kept) [record.offset, ...record.continues].forEach((at) => skipped(out, at));
    offset = record.end;
  }
  return { readable: out };
}
