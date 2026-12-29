// The shape of the shipped `table@1` extension (§7): which cells of a sheet or CSV hold the table, and how its
// columns are read. A workbook reading names its sheet and a CSV reading names its dialect. Pure.

import { checkList, checkTexts, firstProblem, isRecord, isText, optional, optionalText, type Problem } from "./checks.js";

export const TABLE1_ID = "table@1";

// Column letters in either case, as many as the data has (a CSV is not bound to a workbook's grid).
const A1_RANGE = /^\$?[A-Z]+\$?([1-9][0-9]*)(?::\$?[A-Z]+\$?([1-9][0-9]*))?$/i;
export const COLUMN_LETTERS = /^[A-Z]+$/i;
const SOURCES = new Set(["user", "inferred"]);
const CSV_FORMATS = new Set(["text/csv", "text/tab-separated-values"]);
const WORKBOOK_FORMATS = new Set([
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-excel.sheet.macroenabled.12",
  "application/vnd.ms-excel.sheet.binary.macroenabled.12",
  "application/vnd.ms-excel",
  "application/vnd.oasis.opendocument.spreadsheet",
]);

const isNonNegativeInteger = (value: unknown): boolean => Number.isSafeInteger(value) && Number(value) >= 0;

const checkRange = (value: unknown, at: string): Problem => (rangeRows(value) === null ? `${at} must be an A1 range such as "A1:F241"` : null);

function checkExclusion(value: unknown, at: string): Problem {
  if (!isRecord(value)) return `${at} must be an object`;
  return firstProblem(
    () => checkRange(value["range"], `${at}.range`),
    () => (typeof value["reason"] === "string" ? null : `${at}.reason must be a string`),
    () => (typeof value["source"] === "string" && SOURCES.has(value["source"]) ? null : `${at}.source must be "user" or "inferred"`),
  );
}

function checkCsv(value: unknown, at: string): Problem {
  if (!isRecord(value)) return `${at} must be an object`;
  if (!isText(value["delimiter"])) return `${at}.delimiter must be a non-empty string`;
  return firstProblem(
    ...["quote", "encoding", "decimal", "comment"].map((key) => () => optionalText(value[key], `${at}.${key}`)),
    () =>
      value["thousands"] === undefined || value["thousands"] === null || typeof value["thousands"] === "string"
        ? null
        : `${at}.thousands must be a string or null`,
    () => optional(value["skipRows"], () => (isNonNegativeInteger(value["skipRows"]) ? null : `${at}.skipRows must be a non-negative integer`)),
  );
}

function checkField(value: unknown, at: string): Problem {
  if (!isRecord(value)) return `${at} must be an object`;
  if (typeof value["column"] !== "string" || !COLUMN_LETTERS.test(value["column"])) return `${at}.column must be column letters such as "C"`;
  if (typeof value["role"] !== "string") return `${at}.role must be a string`;
  return firstProblem(...["header", "type", "unit", "description"].map((key) => () => optionalText(value[key], `${at}.${key}`)), () =>
    optional(value["confirmed"], () => checkTexts(value["confirmed"], `${at}.confirmed`)),
  );
}

/** `Text/CSV; charset=utf-8` → `text/csv`: media types compare without parameters or case. */
const mediaType = (format: string): string => (format.split(";")[0] ?? "").trim().toLowerCase();

/** A workbook reading must name its sheet, a CSV reading its dialect: neither has a default another plugin could guess. */
function checkFormatSettings(value: Record<string, unknown>, at: string, format: string): Problem {
  const type = mediaType(format);
  if (WORKBOOK_FORMATS.has(type) && !isText(value["sheet"])) return `${at}.sheet is required for a workbook`;
  if (WORKBOOK_FORMATS.has(type) && value["csv"] !== undefined) return `${at}.csv does not apply to a workbook`;
  if (CSV_FORMATS.has(type) && value["csv"] === undefined) return `${at}.csv is required for a CSV or TSV file`;
  return firstProblem(
    () => optionalText(value["sheet"], `${at}.sheet`),
    () => optional(value["csv"], () => checkCsv(value["csv"], `${at}.csv`)),
  );
}

/** The rows `range` spans, or null when it is not an A1 range. */
/** The rows `range` spans, or null when it is not an A1 range with safe-integer rows. `$` marks are allowed. */
function rangeRows(range: unknown): number | null {
  const match = typeof range === "string" ? A1_RANGE.exec(range) : null;
  if (match === null) return null;
  const first = Number(match[1]);
  const last = Number(match[2] ?? match[1]);
  return Number.isSafeInteger(first) && Number.isSafeInteger(last) ? Math.abs(last - first) + 1 : null;
}

function checkHeaderFits(value: Record<string, unknown>, at: string): Problem {
  const rows = rangeRows(value["range"]);
  return rows !== null && Number(value["headerRows"]) > rows ? `${at}.headerRows is more than the ${rows} rows of ${String(value["range"])}` : null;
}

export function checkTable1(value: unknown, at: string, format: string): Problem {
  if (!isRecord(value)) return `${at} must be an object`;
  return firstProblem(
    () => checkRange(value["range"], `${at}.range`),
    () => (isNonNegativeInteger(value["headerRows"]) ? null : `${at}.headerRows must be a non-negative integer`),
    () => checkHeaderFits(value, at),
    () => checkFormatSettings(value, at, format),
    () => optional(value["exclude"], () => checkList(value["exclude"], `${at}.exclude`, checkExclusion)),
    () =>
      optional(value["missingValues"], () =>
        checkList(value["missingValues"], `${at}.missingValues`, (item, itemAt) => (typeof item === "string" ? null : `${itemAt} must be a string`)),
      ),
    () => optional(value["confirmed"], () => checkTexts(value["confirmed"], `${at}.confirmed`)),
    () => checkList(value["fields"], `${at}.fields`, checkField),
  );
}

const tableOn = (extensions: unknown): Record<string, unknown> | null =>
  isRecord(extensions) && isRecord(extensions[TABLE1_ID]) ? extensions[TABLE1_ID] : null;

/** Whether `format` is CSV or TSV by its media type. */
export const isCsvFormat = (format: string): boolean => CSV_FORMATS.has(mediaType(format));

/** Where each `table@1` reading, on a part or dataset-wide, says its cells are: its `sheet` (undefined for none), and
 *  whether it has CSV settings. */
export interface CellsPlace {
  sheet: string | undefined;
  csv: boolean;
}

export const readingPlaces = (description: { parts?: { extensions: unknown }[]; extensions?: unknown }): CellsPlace[] =>
  [description.extensions, ...(description.parts ?? []).map((part) => part.extensions)]
    .map(tableOn)
    .filter((table) => table !== null)
    .map((table) => ({ sheet: typeof table["sheet"] === "string" ? table["sheet"] : undefined, csv: table["csv"] !== undefined }));

/** Whether a `table@1` reading, on any part or dataset-wide, names cells not yet checked against the bytes: any reading
 *  of a file that is not CSV or TSV, whatever the media type says, and any reading naming a sheet (a CSV has none). */
export function readsUncheckedCells(description: { format: string; parts?: { extensions: unknown }[]; extensions?: unknown }): boolean {
  const csvFile = CSV_FORMATS.has(mediaType(description.format));
  const tables = [description.extensions, ...(description.parts ?? []).map((part) => part.extensions)].map(tableOn);
  return tables.some((table) => table !== null && (!csvFile || table["sheet"] !== undefined));
}

/** The properties `table@1` defines on each of its objects; anything else on them belongs to someone else. */
export const TABLE1_KEYS = {
  table: new Set(["sheet", "range", "headerRows", "exclude", "missingValues", "csv", "fields", "confirmed"]),
  field: new Set(["column", "role", "header", "type", "unit", "description", "confirmed"]),
  csv: new Set(["delimiter", "quote", "encoding", "decimal", "comment", "thousands", "skipRows"]),
  exclusion: new Set(["range", "reason", "source"]),
} as const;
