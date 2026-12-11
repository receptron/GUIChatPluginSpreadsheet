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

/** A CSV read with a comment character: the rows a comment line gave are empty and listed. */
export interface CommentedCsv extends ParsedCsv {
  /** The indices in `rows` of the lines that start with the comment character. */
  commentRows: number[];
}

const QUOTE = '"';
const BOM = "\uFEFF";
const LINE_BREAK = /\r\n|\r|\n/g;
const LINE_END_ONLY = /[\r\n]/g;

interface Cursor {
  readonly text: string;
  readonly delimiter: string;
  /** Where an unquoted field ends: the delimiter, a line break, or the comment character at a field's start. */
  readonly fieldEnd: RegExp;
  /** Where the unquoted rest of a field after its quoted part ends: the delimiter or a line break. */
  readonly restEnd: RegExp;
  /** The comment character, or null for none. */
  readonly comment: string | null;
  at: number;
  unclosedQuoteAt: number | null;
  /** Told the characters each search reads. */
  readonly meter: WorkMeter;
}

const HEX = 16;
const UNIT_DIGITS = 4;
/** One UTF-16 code unit as a `\\uXXXX` escape, which means that character alone inside a character class. */
const escapedForClass = (character: string): string => `\\u${character.charCodeAt(0).toString(HEX).padStart(UNIT_DIGITS, "0")}`;
const endingAt = (characters: string[]): RegExp => new RegExp(`[${characters.map(escapedForClass).join("")}\\r\\n]`, "g");

function cursorOver(text: string, delimiter: string, meter: WorkMeter = unmetered, comment: string | null = null): Cursor {
  const body = text.startsWith(BOM) ? text.slice(BOM.length) : text;
  const restEnd = endingAt([delimiter]);
  const fieldEnd = comment === null ? restEnd : endingAt([delimiter, comment]);
  return { text: body, delimiter, fieldEnd, restEnd, comment, at: 0, unclosedQuoteAt: null, meter };
}

/** The characters a search from the cursor read to find what ends at `end`: that character too, when there is one. */
const searchedThrough = (cursor: Cursor, end: number): number => Math.min(end + 1, cursor.text.length) - cursor.at;

/** The unquoted text from the cursor to where `end` matches, or to the end of the text. */
function readUnquoted(cursor: Cursor, ending: RegExp = cursor.fieldEnd): string {
  ending.lastIndex = cursor.at;
  const end = ending.exec(cursor.text)?.index ?? cursor.text.length;
  cursor.meter(searchedThrough(cursor, end));
  const value = cursor.text.slice(cursor.at, end);
  cursor.at = end;
  return value;
}

/** Steps from a comment character at the cursor to the line break that ends its line, answering whether there was one.
 *  `seen`: whether the search that stopped on the comment character already told the meter of it. */
function skipComment(cursor: Cursor, seen: boolean): boolean {
  if (cursor.comment === null || !cursor.text.startsWith(cursor.comment, cursor.at)) return false;
  if (!seen) cursor.meter(cursor.comment.length);
  cursor.at += cursor.comment.length;
  readUnquoted(cursor, LINE_END_ONLY);
  return true;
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
  return [...quoted, readUnquoted(cursor, cursor.restEnd)].join("");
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
  skipComment(cursor, true);
  skipLineBreak(cursor);
  return fields;
}

const lineAt = (text: string, offset: number): number => (text.slice(0, offset).match(LINE_BREAK)?.length ?? 0) + 1;

/** A comment line at the cursor read to its end (an empty row), or else the record there. */
function readLine(cursor: Cursor): { fields: string[]; comment: boolean } {
  if (!skipComment(cursor, false)) return { fields: readRecord(cursor), comment: false };
  skipLineBreak(cursor);
  return { fields: [], comment: true };
}

/** `text` as rows of fields split by `delimiter`, reading `comment` as pandas' C engine reads it: a line starting with
 *  it is a comment line, an empty row listed in `commentRows`; elsewhere outside quotes it ends the line's fields. */
export function parseCommentedCsv(text: string, delimiter: CsvDelimiter, comment: string | null, meter: WorkMeter = unmetered): CommentedCsv {
  const cursor = cursorOver(text, delimiter, meter, comment);
  const rows: string[][] = [];
  const commentRows: number[] = [];
  while (cursor.at < cursor.text.length) {
    const line = readLine(cursor);
    if (line.comment) commentRows.push(rows.length);
    rows.push(line.fields);
  }
  if (cursor.unclosedQuoteAt !== null) meter(cursor.unclosedQuoteAt);
  const unclosedQuoteLine = cursor.unclosedQuoteAt === null ? null : lineAt(cursor.text, cursor.unclosedQuoteAt);
  return { rows, unclosedQuoteLine, commentRows };
}

/** `text` as rows of fields split by `delimiter`. A final line break adds no row; an empty text has none. `meter` is
 *  told the characters each search reads: each character once, the line count for an unclosed quote aside. */
export function parseCsv(text: string, delimiter: CsvDelimiter, meter: WorkMeter = unmetered): ParsedCsv {
  const { rows, unclosedQuoteLine } = parseCommentedCsv(text, delimiter, null, meter);
  return { rows, unclosedQuoteLine };
}

/** How many fields the first record has when split by `delimiter`, a comment ending it. */
const firstRecordWidth = (text: string, delimiter: CsvDelimiter, comment: string | null): number =>
  readRecord(cursorOver(text, delimiter, unmetered, comment)).length;

/** The delimiter that splits the first record, up to a comment, into the most fields; a comma when none splits it. */
export function detectDelimiter(text: string, comment: string | null = null): CsvDelimiter {
  const width = (delimiter: CsvDelimiter): number => firstRecordWidth(text, delimiter, comment);
  return CSV_DELIMITERS.reduce((best, candidate) => (width(candidate) > width(best) ? candidate : best));
}
