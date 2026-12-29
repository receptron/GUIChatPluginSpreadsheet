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
const DATE_TEXT = /^\d{4}[-/]\d{1,2}[-/]\d{1,2}(?:[ T]\d{1,2}:\d{2}(?::\d{2})?)?$/;

type FieldType = "number" | "text" | "date" | "boolean";

const ROLE_OF: Readonly<Record<FieldType, string>> = { number: "value", date: "time", text: "label", boolean: "label" };

/** What one field's text reads as. */
function fieldType(field: string): FieldType {
  const value = csvFieldValue(field);
  if (typeof value === "number") return "number";
  if (typeof value === "boolean") return "boolean";
  return DATE_TEXT.test(field.trim()) ? "date" : "text";
}

/** The one type a column's non-empty fields share, or undefined when they differ or there are none. */
function columnType(fields: readonly string[]): FieldType | undefined {
  const types = [...new Set(fields.filter((field) => field.trim() !== "").map(fieldType))];
  return types.length === 1 ? types[0] : undefined;
}

/** Whether the first record reads as column names: every field is text, and the records below are not all text too. */
function hasHeader(records: readonly string[][], width: number): boolean {
  const [first, ...rest] = records;
  if (first === undefined || rest.length === 0) return false;
  const named = Array.from({ length: width }, (_, at) => first[at] ?? "").every((field) => field.trim() !== "" && fieldType(field) === "text");
  const below = Array.from({ length: width }, (_, at) => columnType(rest.map((record) => record[at] ?? "")));
  return named && below.some((type) => type !== undefined && type !== "text");
}

/** The field reading of column `at`: its letter, header text, and the type and role its values suggest. */
function fieldAt(records: readonly string[][], headerRows: number, at: number): Record<string, unknown> {
  const header = headerRows === 1 ? records[0]?.[at]?.trim() : undefined;
  const type = columnType(records.slice(headerRows).map((record) => record[at] ?? ""));
  return {
    column: indexToColumn(at),
    ...(header === undefined || header === "" ? {} : { header }),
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
  const text = decoded.text.startsWith(BOM) ? decoded.text.slice(BOM.length) : decoded.text;
  // Detected on the first record: empty lines before it are not records (§7), and would split into one field each way.
  const delimiter = detectTakenDelimiter(text.replace(LEADING_EMPTY_LINES, ""), { skipRows: 0, header: null });
  const records = parseCommentedCsv(text, delimiter, null).rows.filter((record) => record.length > 0);
  const width = Math.max(0, ...records.map((record) => record.length));
  if (records.length === 0 || width === 0) return null;
  const headerRows = hasHeader(records, width) ? 1 : 0;
  const fields = Array.from({ length: width }, (_, at) => fieldAt(records, headerRows, at));
  const table = { range: `A1:${indexToColumn(width - 1)}${records.length}`, headerRows, csv: csvSettings(delimiter, decoded.encoding), fields };
  return {
    format: name.toLowerCase().endsWith(".tsv") ? TSV_FORMAT : CSV_FORMAT,
    title: name,
    parts: [{ id: partId, kind: "table", extensions: { "table@1": table } }],
  };
}
