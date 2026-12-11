// CSV and TSV text as rows of fields: RFC 4180, read with the leniency of Python's `csv` reader at its
// defaults, so a file another tool wrote loosely still loads as that reader would load it. Pure.

import { unmetered, type WorkMeter } from "../engine/workMeter";

export const CSV_DELIMITERS = [",", "\t", ";", "|"] as const;
export type CsvDelimiter = (typeof CSV_DELIMITERS)[number];

export interface ParsedCsv {
  rows: string[][];
  /** The line a quote opened on and was never closed (the field then runs to the end), or null. */
  unclosedQuoteLine: number | null;
}

const QUOTE = '"';
const BOM = "\uFEFF";
const LINE_BREAK = /\r\n|\r|\n/g;

interface Cursor {
  readonly text: string;
  readonly delimiter: string;
  /** Where an unquoted field ends: the delimiter or a line break. */
  readonly fieldEnd: RegExp;
  at: number;
  unclosedQuoteAt: number | null;
  /** Told the characters each search reads. */
  readonly meter: WorkMeter;
}

const escapedForClass = (delimiter: string): string => (delimiter === "\t" ? "\\t" : `\\${delimiter}`);

function cursorOver(text: string, delimiter: string, meter: WorkMeter = unmetered): Cursor {
  const body = text.startsWith(BOM) ? text.slice(BOM.length) : text;
  return { text: body, delimiter, fieldEnd: new RegExp(`[${escapedForClass(delimiter)}\\r\\n]`, "g"), at: 0, unclosedQuoteAt: null, meter };
}

/** The characters a search from the cursor read to find what ends at `end`: that character too, when there is one. */
const searchedThrough = (cursor: Cursor, end: number): number => Math.min(end + 1, cursor.text.length) - cursor.at;

/** The unquoted text from the cursor to the next delimiter or line break. */
function readUnquoted(cursor: Cursor): string {
  cursor.fieldEnd.lastIndex = cursor.at;
  const end = cursor.fieldEnd.exec(cursor.text)?.index ?? cursor.text.length;
  cursor.meter(searchedThrough(cursor, end));
  const value = cursor.text.slice(cursor.at, end);
  cursor.at = end;
  return value;
}

/** The pieces of a quoted part, the cursor on its opening quote; a doubled quote is one quote. */
function quotedPieces(cursor: Cursor): string[] {
  const opening = cursor.at;
  const pieces: string[] = [];
  cursor.at += QUOTE.length;
  const closes = (): boolean => {
    const quote = cursor.text.indexOf(QUOTE, cursor.at);
    const end = quote < 0 ? cursor.text.length : quote;
    cursor.meter(searchedThrough(cursor, end));
    pieces.push(cursor.text.slice(cursor.at, end));
    cursor.at = end + QUOTE.length;
    if (quote < 0) cursor.unclosedQuoteAt ??= opening;
    return quote < 0 || cursor.text[cursor.at] !== QUOTE;
  };
  while (!closes()) {
    pieces.push(QUOTE);
    cursor.at += QUOTE.length;
  }
  cursor.at = Math.min(cursor.at, cursor.text.length);
  return pieces;
}

/** One field: a quoted part (only at the field's start) and whatever follows it up to the delimiter, kept as written. */
function readField(cursor: Cursor): string {
  if (cursor.text[cursor.at] !== QUOTE) return readUnquoted(cursor);
  const quoted = quotedPieces(cursor);
  return [...quoted, readUnquoted(cursor)].join("");
}

/** Steps over a line break at the cursor (CRLF, CR or LF), answering whether there was one. */
function skipLineBreak(cursor: Cursor): boolean {
  const char = cursor.text[cursor.at];
  if (char !== "\r" && char !== "\n") return false;
  cursor.at += cursor.text.startsWith("\r\n", cursor.at) ? 2 : 1;
  return true;
}

/** One record: its fields up to a line break or the end of the text. A line with nothing on it is an empty row. */
function readRecord(cursor: Cursor): string[] {
  if (skipLineBreak(cursor)) return [];
  const fields = [readField(cursor)];
  while (cursor.text[cursor.at] === cursor.delimiter) {
    cursor.at += cursor.delimiter.length;
    fields.push(readField(cursor));
  }
  skipLineBreak(cursor);
  return fields;
}

const lineAt = (text: string, offset: number): number => (text.slice(0, offset).match(LINE_BREAK)?.length ?? 0) + 1;

/** `text` as rows of fields split by `delimiter`. A final line break adds no row; an empty text has none. `meter` is
 *  told the characters each search reads: each character once, the line count for an unclosed quote aside. */
export function parseCsv(text: string, delimiter: CsvDelimiter, meter: WorkMeter = unmetered): ParsedCsv {
  const cursor = cursorOver(text, delimiter, meter);
  const rows: string[][] = [];
  while (cursor.at < cursor.text.length) rows.push(readRecord(cursor));
  if (cursor.unclosedQuoteAt !== null) meter(cursor.unclosedQuoteAt);
  const unclosedQuoteLine = cursor.unclosedQuoteAt === null ? null : lineAt(cursor.text, cursor.unclosedQuoteAt);
  return { rows, unclosedQuoteLine };
}

/** How many fields the first record has when split by `delimiter`. */
const firstRecordWidth = (text: string, delimiter: CsvDelimiter): number => readRecord(cursorOver(text, delimiter)).length;

/** The delimiter that splits the first record into the most fields; a comma when none splits it. */
export function detectDelimiter(text: string): CsvDelimiter {
  return CSV_DELIMITERS.reduce((best, candidate) => (firstRecordWidth(text, candidate) > firstRecordWidth(text, best) ? candidate : best));
}
