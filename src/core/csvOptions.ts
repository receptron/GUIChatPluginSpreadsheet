// The reading options a sheet's `csv` asks for, as pandas `read_csv` names them: encoding, decimal,
// thousands, naValues, skipRows, header, comment, skipFooter. Each check throws the sentence saying what is wrong. Pure.

import { isCsvEncoding } from "./csvDecode";
import {
  CSV_DECIMAL_MARKS,
  CSV_GROUP_SEPARATORS,
  DEFAULT_CSV_NUMBER_FORMAT,
  type CsvDecimalMark,
  type CsvGroupSeparator,
  type CsvNumberFormat,
} from "./csvNumbers";

export interface CsvOptions {
  /** The encoding asked for, or null to detect it. */
  encoding: string | null;
  format: CsvNumberFormat;
  /** Whether `decimal` or `thousands` was given rather than taken from the default. */
  formatGiven: boolean;
  naValues: string[];
  skipRows: number;
  /** The row, counted after `skipRows` from 1, holding the column names; null for none. */
  header: number | null;
  /** The character that starts a comment, or null for none. */
  comment: string | null;
  /** How many rows at the end of the file to leave out. */
  skipFooter: number;
}

/** The most missing-value markers a request lists. */
export const MAX_CSV_NA_VALUES = 100;

const listed = (values: readonly string[]): string => values.map((value) => JSON.stringify(value)).join(", ");
const isDecimalMark = (value: unknown): value is CsvDecimalMark => CSV_DECIMAL_MARKS.some((mark) => mark === value);
const isGroupSeparator = (value: unknown): value is CsvGroupSeparator => CSV_GROUP_SEPARATORS.some((mark) => mark === value);
const isCount = (value: unknown, least: number): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= least;
const isStringList = (value: unknown): value is string[] => Array.isArray(value) && value.every((entry) => typeof entry === "string");

function encodingOf(value: unknown): string | null {
  if (value === undefined) return null;
  if (typeof value !== "string" || !isCsvEncoding(value))
    throw new Error('csv.encoding must name an encoding such as "utf-8", "shift_jis" (cp932) or "windows-1252"');
  return value;
}

/** `fallback` for the mark `csv` leaves out, unless it is the mark `csv` gives for the other, where the default is taken. */
function fallbackBeside(fallback: CsvNumberFormat, decimal: CsvDecimalMark | undefined, thousands: CsvGroupSeparator | null | undefined): CsvNumberFormat {
  const keepsDecimal = thousands === undefined || thousands !== fallback.decimal;
  const keepsThousands = decimal === undefined || decimal !== fallback.thousands;
  return {
    decimal: keepsDecimal ? fallback.decimal : DEFAULT_CSV_NUMBER_FORMAT.decimal,
    thousands: keepsThousands ? fallback.thousands : DEFAULT_CSV_NUMBER_FORMAT.thousands,
  };
}

/** The format `csv` asks for, each mark it leaves out taken from `given` as `fallbackBeside` allows. */
function formatOf(csv: Record<string, unknown>, given: CsvNumberFormat): CsvNumberFormat {
  const [decimal, thousands] = [csv["decimal"], csv["thousands"]];
  if (decimal !== undefined && !isDecimalMark(decimal)) throw new Error(`csv.decimal must be one of ${listed(CSV_DECIMAL_MARKS)}`);
  if (thousands !== undefined && thousands !== null && !isGroupSeparator(thousands))
    throw new Error(`csv.thousands must be one of ${listed(CSV_GROUP_SEPARATORS)}`);
  const fallback = fallbackBeside(given, decimal, thousands);
  const format = { decimal: decimal ?? fallback.decimal, thousands: thousands === undefined ? fallback.thousands : thousands };
  if (format.decimal === format.thousands) throw new Error("csv.decimal and csv.thousands must differ");
  return format;
}

function naValuesOf(value: unknown): string[] {
  if (value === undefined) return [];
  if (!isStringList(value) || value.length > MAX_CSV_NA_VALUES)
    throw new Error(`csv.naValues must be a list of at most ${MAX_CSV_NA_VALUES} strings, e.g. ["N/A", "-"]`);
  return value;
}

/** The characters a comment cannot be: the quote and the line breaks. */
const NOT_COMMENTS = new Set(['"', "\r", "\n"]);

function commentOf(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string" || value.length !== 1 || NOT_COMMENTS.has(value))
    throw new Error('csv.comment must be one character, such as "#", other than a quote or a line break');
  return value;
}

function countOf(value: unknown, name: string, least: number): number | null {
  if (value === undefined) return null;
  if (!isCount(value, least)) throw new Error(`csv.${name} must be a whole number of at least ${least}`);
  return value;
}

/** The options `csv` asks for; `fallback` is the number format when neither decimal nor thousands is given. */
export function csvOptionsOf(csv: Record<string, unknown>, fallback: CsvNumberFormat = DEFAULT_CSV_NUMBER_FORMAT): CsvOptions {
  return {
    encoding: encodingOf(csv["encoding"]),
    format: formatOf(csv, fallback),
    formatGiven: csv["decimal"] !== undefined || csv["thousands"] !== undefined,
    naValues: naValuesOf(csv["naValues"]),
    skipRows: countOf(csv["skipRows"], "skipRows", 0) ?? 0,
    header: countOf(csv["header"], "header", 1),
    comment: commentOf(csv["comment"]),
    skipFooter: countOf(csv["skipFooter"], "skipFooter", 0) ?? 0,
  };
}

const LINE_END = /\r\n|\r|\n/g;
const BOM = "\uFEFF";

type RowsOptions = Pick<CsvOptions, "skipRows" | "header"> & Partial<Pick<CsvOptions, "comment">>;

/** The text from the first row a sheet takes, counting lines, to detect the delimiter on that row rather than on a
 *  title above it: `skipRows` lines, then the comment lines and the rows above the header. */
export function textFromFirstRowTaken(text: string, { skipRows, header, comment = null }: RowsOptions): string {
  const lineEnd = new RegExp(LINE_END.source, "g");
  const nextLine = (): boolean => lineEnd.exec(text) !== null;
  const lineStart = (): number => (lineEnd.lastIndex === 0 && text.startsWith(BOM) ? BOM.length : lineEnd.lastIndex);
  const atComment = (): boolean => comment !== null && text.startsWith(comment, lineStart());
  if (!Array.from({ length: skipRows }).every(nextLine)) return "";
  let aboveHeader = (header ?? 1) - 1;
  while (atComment() || aboveHeader > 0) {
    if (!atComment()) aboveHeader -= 1;
    if (!nextLine()) return "";
  }
  return text.slice(lineEnd.lastIndex);
}
