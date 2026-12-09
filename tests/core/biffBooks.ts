// BIFF8 records built byte by byte for the .xls tests, and .xls files made of LibreOffice's plain.xls with records
// added to its sheet.

import { readFileSync } from "node:fs";
import * as XLSX from "xlsx";
import { cfbRoot } from "../../src/core/cfbStreams.js";

const BYTE_MASK = 0xff;
const BYTE_BITS = 8;
const WORD_BYTES = 4;

export const u16 = (value: number): number[] => [value & BYTE_MASK, (value >> BYTE_BITS) & BYTE_MASK];
const u32 = (value: number): number[] => [...u16(value & 0xffff), ...u16(value >>> 16)];

/** A record of `type` holding `data`. */
export const record = (type: number, data: readonly number[]): number[] => [...u16(type), ...u16(data.length), ...data];

/** A shared-formula reference to the formula whose cell is at `row`, `col`. */
export const ptgExp = (row: number, col: number): number[] => [0x01, ...u16(row), ...u16(col)];
/** The number `value` as a formula token. */
export const ptgInt = (value: number): number[] => [0x1e, ...u16(value)];

/** A cell formula at `row`, `col` with the tokens `tokens`, and `extra` after them. */
export const formulaRecord = (row: number, col: number, tokens: readonly number[], extra: readonly number[] = []): number[] =>
  record(0x0006, [
    ...u16(row),
    ...u16(col),
    ...u16(15),
    ...Array.from({ length: 8 }, () => 0),
    ...u16(0),
    ...u32(0),
    ...u16(tokens.length),
    ...tokens,
    ...extra,
  ]);
/** A shared formula over the one cell `row`, `col`. */
export const sharedFormulaRecord = (row: number, col: number, tokens: readonly number[]): number[] =>
  record(0x04bc, [...u16(row), ...u16(row), col, col, 0, 1, ...u16(tokens.length), ...tokens]);
/** An array formula over the one cell `row`, `col`. */
export const arrayRecord = (row: number, col: number, tokens: readonly number[]): number[] =>
  record(0x0221, [...u16(row), ...u16(row), col, col, ...u16(0), ...u32(0), ...u16(tokens.length), ...tokens]);

const PLAIN = new URL("./fixtures/xls/plain.xls", import.meta.url);

/** The workbook stream of plain.xls: one sheet holding 1 and =A1*2. */
export function plainStream(): Uint8Array {
  const stream = cfbRoot(new Uint8Array(readFileSync(PLAIN)))?.stream("Workbook");
  if (!stream) throw new Error("plain.xls has no workbook stream");
  return stream;
}

/** Where the sheet's EOF record starts in plain.xls's stream: records added before it are the sheet's. */
function sheetEnd(stream: Uint8Array): number {
  let offset = 0;
  let inSheet = false;
  const word = (at: number): number => (stream[at] ?? 0) | ((stream[at + 1] ?? 0) << BYTE_BITS);
  while (offset + WORD_BYTES <= stream.length) {
    if (word(offset) === 0x0809) inSheet = word(offset + 6) === 0x0010;
    if (word(offset) === 0x000a && inSheet) return offset;
    offset += WORD_BYTES + word(offset + 2);
  }
  throw new Error("plain.xls has no sheet");
}

/** plain.xls's workbook stream with `records` added at the end of its sheet. */
export function streamWithSheetRecords(records: readonly number[]): Uint8Array {
  const stream = plainStream();
  const at = sheetEnd(stream);
  return Uint8Array.from([...stream.subarray(0, at), ...records, ...stream.subarray(at)]);
}

/** A compound file holding `stream` as its workbook stream, and `others` beside it. */
export function xlsFile(stream: Uint8Array, others: Record<string, Uint8Array> = {}): Uint8Array {
  const container = XLSX.CFB.utils.cfb_new();
  XLSX.CFB.utils.cfb_add(container, "Workbook", stream);
  Object.entries(others).forEach(([name, content]) => XLSX.CFB.utils.cfb_add(container, name, content));
  return new Uint8Array(XLSX.CFB.write(container, { type: "array" }));
}
