// The reply's sentences about a sheet loaded from CSV: its size, the encoding read and why, the
// options applied, and what looks like an option that was not given. Pure.

import type { CsvDelimiter } from "./csvParse";
import type { CsvSheetData } from "./csvCells";
import type { DecodedCsv } from "./csvDecode";
import type { CsvOptions } from "./csvOptions";
import { isDefaultNumberFormat, looksDecimalComma } from "./csvNumbers";
import { cutJson, cutText } from "./cutText";
import { fieldCountSaid, type FieldCountMismatch } from "./csvFieldCounts";
import type { ColumnSpan } from "./fixedWidth";

const DELIMITER_NAMES: Readonly<Record<CsvDelimiter, string>> = { ",": "comma", "\t": "tab", ";": "semicolon", "|": "vertical bar" };

/** How the text was split into fields: by a delimiter, or by fixed-width columns, given or inferred from its first lines. */
export type CsvReading = { delimiter: CsvDelimiter } | { spans: readonly ColumnSpan[]; inferredFrom: number | null };

/** What the note says about one loaded CSV. */
export interface CsvLoad {
  sheet: string;
  reading: CsvReading;
  loaded: CsvSheetData;
  unclosedQuoteLine: number | null;
  /** How a file's bytes were decoded; null for text given in the call. */
  decoded: DecodedCsv | null;
  options: CsvOptions;
  /** The rows the file has, before any were left out. */
  fileRows: number;
  /** The file's row number of the sheet's row 1, or null when no row was taken. */
  fileRowOne: number | null;
  /** The comment lines (for fixed-width text, the lines with no field) and footer rows left out. */
  commentLines: number;
  footerRows: number;
  /** The loaded rows with another field count than row 1, and row 1's count. */
  mismatches: readonly FieldCountMismatch[];
  width: number;
  /** The data fields loaded (the header's aside). */
  dataFields: readonly string[];
  /** The limits a sheet loads within, as the reply states them. */
  limits: string;
}

const ENCODING_NAMES: Readonly<Record<string, string>> = { "utf-8": "UTF-8", shift_jis: "Shift_JIS (CP932)", "utf-16le": "UTF-16LE", "utf-16be": "UTF-16BE" };
const encodingName = (encoding: string): string => ENCODING_NAMES[encoding] ?? encoding;

/** What row 1 of the sheet is: the file's row `fileRowOne`, or, with no row taken, the row the options point at. */
function rowOneSaid({ skipRows, header }: CsvOptions, fileRowOne: number | null): string {
  const fileRow = fileRowOne ?? skipRows + (header ?? 1);
  if (header !== null) return `row 1 is the header (row ${fileRow} of the file), kept as text`;
  return fileRow === 1 ? "row 1 as written" : `row 1 is row ${fileRow} of the file`;
}

/** The sentence about the comment lines and footer rows left out; "" for none. */
function leftOutSaid({ commentLines, footerRows, reading }: CsvLoad): string {
  const dropped = "delimiter" in reading ? "comment line" : "line with no field";
  const parts = [
    commentLines > 0 ? `${commentLines} ${commentLines === 1 ? dropped : dropped.replace("line", "lines")}` : "",
    footerRows > 0 ? `the last ${footerRows} row${footerRows === 1 ? "" : "s"} (csv.skipFooter)` : "",
  ].filter((part) => part !== "");
  return parts.length === 0 ? "" : ` ${parts.join(" and ")} ${commentLines + footerRows === 1 ? "was" : "were"} left out.`;
}

/** The sentence about the encoding read, "" for a file that is plain UTF-8 (or text given in the call). */
function encodingSaid(decoded: DecodedCsv | null): string {
  if (decoded === null) return "";
  const name = encodingName(decoded.encoding);
  if (decoded.source === "given") return ` It was read as ${name}, as csv.encoding asked.`;
  if (decoded.source === "not utf-8")
    return ` Its bytes are not UTF-8, so it was read as ${name} (detected); give csv.encoding to read it as another encoding.`;
  if (decoded.source === "undecodable") {
    return ` Its bytes are neither UTF-8 nor Shift_JIS, so it was read as UTF-8 with the bytes it cannot read shown as �; give csv.encoding (e.g. "windows-1252") to read it.`;
  }
  return decoded.source === "byte-order mark" && decoded.encoding !== "utf-8" ? ` It was read as ${name}, as its byte-order mark says.` : "";
}

/** The sentences about the number format and missing-value markers applied, or the decimal comma the fields suggest. */
function numbersSaid({ options, dataFields }: CsvLoad): string {
  const { format, formatGiven, naValues } = options;
  const sentences: string[] = [];
  if (formatGiven || !isDefaultNumberFormat(format))
    sentences.push(
      ` Numbers were read with ${JSON.stringify(format.decimal)} as the decimal mark${format.thousands === null ? "" : ` and ${JSON.stringify(format.thousands)} between thousands`}${formatGiven ? "" : ", as the workbook's locale writes them"}.`,
    );
  const markers = new Set(naValues);
  if (markers.size > 0) sentences.push(` ${dataFields.filter((field) => markers.has(field)).length} fields matching csv.naValues were left empty.`);
  const decimalComma = formatGiven || format.decimal === "," ? undefined : dataFields.find(looksDecimalComma);
  if (decimalComma !== undefined) {
    sentences.push(
      ` Fields such as ${cutJson(decimalComma)} look like numbers written with a decimal comma and stayed text; give csv.decimal "," (and csv.thousands ".") to read them as numbers.`,
    );
  }
  return sentences.join("");
}

/** What the text was read as: CSV with its delimiter, or fixed-width text with its columns. */
function readingSaid(reading: CsvReading): string {
  if ("delimiter" in reading) return `CSV (${DELIMITER_NAMES[reading.delimiter]}-separated)`;
  const inferred = reading.inferredFrom === null ? "" : `, inferred from its first ${reading.inferredFrom} lines`;
  return `fixed-width text (columns at characters ${cutJson(reading.spans)}, counted from 0${inferred})`;
}

/** The reply's sentences about one loaded sheet. */
export function csvLoadNote(load: CsvLoad): string {
  const { sheet, reading, loaded, unclosedQuoteLine, options } = load;
  const columns = loaded.data.reduce((widest, row) => Math.max(widest, row.length), 0);
  const sentences = [
    ` Sheet "${cutText(sheet)}" was loaded from ${readingSaid(reading)}: ${loaded.keptRows} rows, ${columns} columns, ${rowOneSaid(options, load.fileRowOne)}.`,
  ];
  if (loaded.totalRows === 0)
    sentences.push(
      load.fileRows === 0 ? ` The ${"delimiter" in reading ? "CSV" : "text"} was empty.` : ` No rows were left: the file has only ${load.fileRows}.`,
    );
  if (loaded.keptRows < loaded.totalRows) {
    sentences.push(` Only the first ${loaded.keptRows} of its ${loaded.totalRows} rows were loaded: a sheet takes at most ${load.limits} from a CSV.`);
  }
  sentences.push(leftOutSaid(load), fieldCountSaid(load.mismatches, load.width, options.header !== null));
  if (unclosedQuoteLine !== null) sentences.push(` A quote opened on line ${unclosedQuoteLine} is never closed, so the rest of the file is one field.`);
  sentences.push(encodingSaid(load.decoded), numbersSaid(load));
  return sentences.join("");
}
