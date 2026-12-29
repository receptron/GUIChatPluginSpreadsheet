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
const LEADING_EMPTY_LINES = /^(?:\r?\n)+/;
const DATE_TEXT = /^\d{4}[-/](\d{1,2})[-/](\d{1,2})(?:[ T]\d{1,2}:\d{2}(?::\d{2})?)?$/;
const MONTHS = 12;
const LONGEST_MONTH_DAYS = 31;

type FieldType = "number" | "text" | "date" | "boolean";

const ROLE_OF: Readonly<Record<FieldType, string>> = { number: "value", date: "time", text: "label", boolean: "label" };

/** Whether a text names a calendar date (and maybe a time): year, a month 1-12, a day 1-31. */
function isDateText(text: string): boolean {
  const [, month, day] = DATE_TEXT.exec(text) ?? [];
  const inRange = (part: string | undefined, most: number): boolean => part !== undefined && Number(part) >= 1 && Number(part) <= most;
  return inRange(month, MONTHS) && inRange(day, LONGEST_MONTH_DAYS);
}

/** What one field's text reads as. */
function fieldType(field: string): FieldType {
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

/** A draft reading of `bytes` as one table: the whole file from A1, or null when it holds no record. `name` is the file
 *  name, used as the title and to tell a .tsv. Records are counted as §7 reads them: empty lines are not records. */
export function csvDataDraft(bytes: Uint8Array, name: string, partId: string): ImportDraft | null {
  const decoded = decodeCsvBytes(bytes, null);
  // The parser drops the one leading byte-order mark §7 ignores. The delimiter is detected on the first record: empty
  // lines before it are not records (§7), and would split into one field each way.
  const unmarked = decoded.text.startsWith(BOM) ? decoded.text.slice(BOM.length) : decoded.text;
  const delimiter = detectTakenDelimiter(unmarked.replace(LEADING_EMPTY_LINES, ""), { skipRows: 0, header: null });
  const records = parseCommentedCsv(decoded.text, delimiter, null).rows.filter((record) => record.length > 0);
  const width = records.reduce((widest, record) => Math.max(widest, record.length), 0);
  if (width === 0) return null;
  const headerRows = hasHeader(records, width) ? 1 : 0;
  const types = columnTypes(records.slice(headerRows), width);
  const fields = types.map((type, at) => fieldAt(headerRows === 1 ? records[0]?.[at] : undefined, type, at));
  const table = { range: `A1:${indexToColumn(width - 1)}${records.length}`, headerRows, csv: csvSettings(delimiter, decoded.encoding), fields };
  return {
    format: name.toLowerCase().endsWith(".tsv") ? TSV_FORMAT : CSV_FORMAT,
    title: name,
    parts: [{ id: partId, kind: "table", extensions: { "table@1": table } }],
  };
}
