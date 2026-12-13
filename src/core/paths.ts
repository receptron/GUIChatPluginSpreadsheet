// Where a spreadsheet lives in the host's shared artifacts area. The layout
// matches what MulmoClaude has always written, so workbooks saved before this
// package took over still open.

import { ARTIFACTS_ROOT } from "gui-chat-protocol";

const SPREADSHEET_DIR = "spreadsheets";
const SPREADSHEET_EXT = ".json";
const FILE_ID_HEX_LENGTH = 16;
const MONTH_DIGITS = 2;

export interface SpreadsheetPath {
  /** Relative to the artifacts root — what `files.artifacts` takes. */
  relPath: string;
  /** Workspace-relative — what the tool reports and the View dispatches. */
  filePath: string;
}

const yearMonthUtc = (now: Date): string => `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(MONTH_DIGITS, "0")}`;

const randomFileId = (): string => globalThis.crypto.randomUUID().split("-").join("").slice(0, FILE_ID_HEX_LENGTH);

export function spreadsheetArtifactPath(now: Date = new Date(), fileId: string = randomFileId()): SpreadsheetPath {
  const relPath = `${SPREADSHEET_DIR}/${yearMonthUtc(now)}/${fileId}${SPREADSHEET_EXT}`;
  return { relPath, filePath: `${ARTIFACTS_ROOT}/${relPath}` };
}

const UNSAFE_SEGMENTS = new Set(["", ".", ".."]);

/** True for a workspace-relative path inside `artifacts/spreadsheets/` ending
 *  in `.json`, with no traversal, empty, or backslash segments. */
export function isSpreadsheetArtifactPath(value: unknown): value is string {
  if (typeof value !== "string") return false;
  if (!value.startsWith(`${ARTIFACTS_ROOT}/${SPREADSHEET_DIR}/`)) return false;
  if (!value.endsWith(SPREADSHEET_EXT) || value.includes("\\")) return false;
  return !value.split("/").some((segment) => UNSAFE_SEGMENTS.has(segment));
}

/** `artifacts/spreadsheets/…` → `spreadsheets/…`. Assumes the input passed
 *  `isSpreadsheetArtifactPath`. */
export const toArtifactsRelative = (filePath: string): string => filePath.slice(ARTIFACTS_ROOT.length + 1);

const CSV_FILE = /\.(?:csv|tsv|txt)$/i;
const XLSX_FILE = /\.(?:xls[xm]?|ods)$/i;
const JSON_FILE = /\.(?:json|jsonl|ndjson)$/i;
const PARQUET_FILE = /\.parquet$/i;
const EXPORT_FILE = /\.(?:xlsx|ods|csv|json|jsonl|ndjson)$/i;

/** True for a workspace-relative path inside `artifacts/` whose name `extension` matches, with no traversal,
 *  empty, or backslash segments: a file `files.artifacts` can read. */
function isArtifactsFileOf(value: string, extension: RegExp): boolean {
  if (!value.startsWith(`${ARTIFACTS_ROOT}/`) || !extension.test(value) || value.includes("\\")) return false;
  return !value.split("/").some((segment) => UNSAFE_SEGMENTS.has(segment));
}

/** A `.csv`, `.tsv` or `.txt` file under `artifacts/` a CSV import can read. */
export const isArtifactsCsvPath = (value: string): boolean => isArtifactsFileOf(value, CSV_FILE);

/** A `.xlsx`, `.xlsm` or `.ods` workbook under `artifacts/` that can be opened. */
export const isArtifactsXlsxPath = (value: string): boolean => isArtifactsFileOf(value, XLSX_FILE);

/** A `.json`, `.jsonl` or `.ndjson` file under `artifacts/` a JSON import can read. */
export const isArtifactsJsonPath = (value: string): boolean => isArtifactsFileOf(value, JSON_FILE);

/** A `.parquet` file under `artifacts/` a Parquet import can read. */
export const isArtifactsParquetPath = (value: string): boolean => isArtifactsFileOf(value, PARQUET_FILE);
/** A folder name as a disk that ignores case and Unicode form may read it ("ſpreadsheets" is "spreadsheets" there). */
const foldedName = (segment: string): string => segment.normalize("NFKC").toUpperCase().toLowerCase();

/** Whether `value` is in `artifacts/spreadsheets/`, where saved workbooks are kept, as a folding disk reads the folder. */
export const isInSpreadsheetsFolder = (value: string): boolean => foldedName(value.split("/")[1] ?? "") === SPREADSHEET_DIR;

/** An `.xlsx`, `.ods`, `.csv`, `.json`, `.jsonl` or `.ndjson` file under `artifacts/` a call's `export` may write: never a JSON
 *  one in `artifacts/spreadsheets/`, so no export can write over a saved workbook's `.json`. */
export const isArtifactsExportPath = (value: string): boolean =>
  isArtifactsFileOf(value, EXPORT_FILE) && !(JSON_FILE.test(value) && isInSpreadsheetsFolder(value));
