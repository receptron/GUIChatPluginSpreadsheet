// A first reading of a CSV or TSV file as a data description draft (Revision 25, §7 `table@1`): how it is split and
// decoded, as the CSV import reads it, the header row and each column's header, type and role. Every property is
// inferred, none confirmed: the user confirms them afterwards. Pure.

import { indexToColumn } from "agentcalc/internal/parser";
import { csvFieldValue } from "./csvCells";
import { decodeCsvBytes } from "./csvDecode";
import { detectTakenDelimiter } from "./csvDetect";
import { parseCommentedCsv, type CsvDelimiter } from "./csvParse";
import type { ImportDraft } from "./dataDescription/importData";

const CSV_FORMAT = "text/csv";
const TSV_FORMAT = "text/tab-separated-values";
const DEFAULT_ENCODING = "utf-8";
const BOM = "\uFEFF";
/** The first character that is not a line break (a line feed, a carriage return, or both, as the parser reads them). */
const NOT_LINE_BREAK = /[^\r\n]/;
const DATE_TEXT = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/;
const HOURS = 24;
const MAX_TYPED_FIELD_CHARS = 64;
/** The plain number the CSV import reads (`csvCells`), written so that a failing match backtracks in linear time. */
const LINEAR_PLAIN_NUMBER = /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?$/;
const MINUTES = 60;
const TSV_NAME = /\.tsv$/i;
/** The most columns a first reading describes: a spreadsheet's widest sheet (XFD). */
export const DRAFT_MAX_COLUMNS = 16_384;

type FieldType = "number" | "text" | "date" | "boolean";

const ROLE_OF: Readonly<Record<FieldType, string>> = { number: "value", date: "time", text: "label", boolean: "label" };

/** Whether year, month and day name a day of the calendar: February 29 only in a leap year, no April 31. */
function isCalendarDay(year: number, month: number, day: number): boolean {
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/** Whether a text names a calendar date, and maybe a time of day within it. */
function isDateText(text: string): boolean {
  const match = DATE_TEXT.exec(text);
  if (match === null) return false;
  const [year, month, day, hour, minute, second] = match.slice(1).map((part) => (part === undefined ? 0 : Number(part)));
  const timeFits = (hour ?? 0) < HOURS && (minute ?? 0) < MINUTES && (second ?? 0) < MINUTES;
  return timeFits && isCalendarDay(year ?? 0, month ?? 0, day ?? 0);
}

/** What one field's text reads as. The number reading takes time growing with the square of a field's length when it
 *  fails, so a long field is read only when it is spelled as a plain number, checked first in linear time; no date or
 *  logical value is written so long. */
function fieldType(field: string): FieldType {
  const trimmed = field.trim();
  if (trimmed.length > MAX_TYPED_FIELD_CHARS && !LINEAR_PLAIN_NUMBER.test(trimmed)) return "text";
  const value = csvFieldValue(field);
  if (typeof value === "number") return "number";
  if (typeof value === "boolean") return "boolean";
  return isDateText(field.trim()) ? "date" : "text";
}

/** Each column's one shared type over `records`, undefined where they differ or there are none. One visit per field
 *  the records hold, so a ragged file costs what it holds, not its rows times its widest row. */
function columnTypes(records: readonly string[][], width: number): (FieldType | undefined)[] {
  const seen = records.reduce<Set<FieldType>[]>(
    (sets, record) => {
      record.forEach((field, at) => (field.trim() === "" ? undefined : sets[at]?.add(fieldType(field))));
      return sets;
    },
    Array.from({ length: width }, () => new Set<FieldType>()),
  );
  return seen.map((types) => (types.size === 1 ? [...types][0] : undefined));
}

/** Whether the first record reads as column names: a text in every column, over a column that holds another type. */
function hasHeader(records: readonly string[][], width: number): boolean {
  const first = records[0];
  if (first === undefined || records.length < 2 || first.length < width) return false;
  const named = first.every((field) => field.trim() !== "" && fieldType(field) === "text");
  return named && columnTypes(records.slice(1), width).some((type) => type !== undefined && type !== "text");
}

/** The field reading of column `at`: its letter, its header as written, and the type and role its values suggest. */
function fieldAt(header: string | undefined, type: FieldType | undefined, at: number): Record<string, unknown> {
  return {
    column: indexToColumn(at),
    ...(header === undefined || header.trim() === "" ? {} : { header }),
    role: type === undefined ? "label" : ROLE_OF[type],
    ...(type === undefined ? {} : { type }),
  };
}

/** The CSV settings a reader needs to split the file as the import did: non-default ones only, the delimiter always. */
const csvSettings = (delimiter: CsvDelimiter, encoding: string): Record<string, unknown> => ({
  delimiter,
  ...(encoding === DEFAULT_ENCODING ? {} : { encoding }),
});

/** How many empty lines a text starts with, found by a scan whose stack does not grow with their number. */
function leadingEmptyLines(text: string): number {
  const end = text.search(NOT_LINE_BREAK);
  const breaks = end === -1 ? text : text.slice(0, end);
  return breaks.replaceAll("\r\n", "\n").length;
}

/** The delimiter of a text's first record, as the CSV import detects it. Empty lines before that record are not records
 *  (§7) and would split into one field each way, so they are skipped where they stand: the text is not changed, so the
 *  detection and the split agree on what is at its start. */
function detectedDelimiter(text: string): CsvDelimiter {
  const afterMark = text.startsWith(BOM) ? text.slice(BOM.length) : text;
  return detectTakenDelimiter(text, { skipRows: leadingEmptyLines(afterMark), header: null });
}

/** A draft reading of `bytes` as one table: the whole file from A1, or null when it holds no record. `name` is the file
 *  name, used as the title and to tell a .tsv. Records are counted as §7 reads them: empty lines are not records. */
export function csvDataDraft(bytes: Uint8Array, name: string, partId: string): ImportDraft | null {
  const decoded = decodeCsvBytes(bytes, null);
  const delimiter = TSV_NAME.test(name) ? "\t" : detectedDelimiter(decoded.text);
  const records = parseCommentedCsv(decoded.text, delimiter, null).rows.filter((record) => record.length > 0);
  const width = records.reduce((widest, record) => Math.max(widest, record.length), 0);
  if (width === 0) return null;
  if (width > DRAFT_MAX_COLUMNS) throw new RangeError(`${name} has ${width} columns; a first reading describes at most ${DRAFT_MAX_COLUMNS}`);
  const headerRows = hasHeader(records, width) ? 1 : 0;
  const types = columnTypes(records.slice(headerRows), width);
  const fields = types.map((type, at) => fieldAt(headerRows === 1 ? records[0]?.[at] : undefined, type, at));
  const table = { range: `A1:${indexToColumn(width - 1)}${records.length}`, headerRows, csv: csvSettings(delimiter, decoded.encoding), fields };
  return {
    format: TSV_NAME.test(name) ? TSV_FORMAT : CSV_FORMAT,
    title: name,
    parts: [{ id: partId, kind: "table", extensions: { "table@1": table } }],
  };
}
