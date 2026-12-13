// Sheets of a tool call that load their cells from a Parquet file (`parquet: { file }`), turned into ordinary sheets
// before anything else reads the workbook, with the reply's sentences about each. hyparquet is imported here only,
// when a call names a Parquet file, so no other path loads it. Bounded as the other imports are: the bytes read and
// the cells loaded.

import type { FileOps } from "gui-chat-protocol";
import type { FileMetaData } from "hyparquet";
import { MAX_CSV_MB } from "./csvImport";
import { cutText } from "./cutText";
import { IMPORT_LIMITS, importLimitsText, type ImportLimits } from "./importCellBudget";
import { parquetColumnOf, type ParquetColumn } from "./parquetColumns";
import { withConvertedType } from "./parquetConvertedTypes";
import { parquetProblem } from "./parquetProblem";
import { parquetFileOf } from "./parquetRequest";
import { keptParquetRows, parquetSheetData } from "./parquetSheet";
import { isArtifactsParquetPath, toArtifactsRelative } from "./paths";
import { sheetsFrom } from "./sourcedSheets";
import type { SpreadsheetCell } from "./types";

const BYTES_PER_MB = 1024 * 1024;
/** The largest Parquet file read, in bytes. */
const MAX_PARQUET_BYTES = MAX_CSV_MB * BYTES_PER_MB;

const tooLarge = (file: string, size: number): Error =>
  new Error(`parquet.file "${file}" is ${size} bytes; a Parquet import reads at most ${MAX_PARQUET_BYTES}`);

/** The bytes of a requested Parquet file, read through `files.artifacts` within the size limit. */
async function fileBytes(file: string, artifacts: FileOps | null): Promise<ArrayBuffer> {
  if (!isArtifactsParquetPath(file)) throw new Error(`parquet.file "${file}" must be a .parquet file under artifacts/ in the workspace`);
  if (!artifacts) throw new Error(`This host does not provide files.artifacts, so parquet.file "${file}" cannot be read`);
  const relPath = toArtifactsRelative(file);
  if (!(await artifacts.exists(relPath))) throw new Error(`parquet.file "${file}" does not exist`);
  const { size } = await artifacts.stat(relPath);
  if (size > MAX_PARQUET_BYTES) throw tooLarge(file, size);
  const bytes = await artifacts.readBytes(relPath);
  if (bytes.length > MAX_PARQUET_BYTES) throw tooLarge(file, bytes.length);
  // A copy, so the reader gets a plain ArrayBuffer holding exactly the file whatever the host's bytes view.
  return Uint8Array.from(bytes).buffer;
}

/** What a Parquet file loads: its columns, the rows kept, and how many rows it holds. */
export interface ParquetTable {
  columns: ParquetColumn[];
  rows: unknown[][];
  totalRows: number;
}

/** The columns and the rows that fit `limits` of a file whose metadata is read; each column is decoded as its logical
 *  type says, and binary stays bytes rather than being read as UTF-8. */
export async function parquetTableOf(buffer: ArrayBuffer, fileMetadata: FileMetaData, limits: ImportLimits): Promise<ParquetTable> {
  const { parquetSchema, parquetRead } = await import("hyparquet");
  const metadata = { ...fileMetadata, schema: fileMetadata.schema.map(withConvertedType) };
  const columns = parquetSchema(metadata).children.map((child) => parquetColumnOf(child.element));
  const totalRows = Number(metadata.num_rows);
  const kept = keptParquetRows(totalRows, columns.length, limits);
  const read: unknown[][][] = [];
  if (kept > 0) await parquetRead({ file: buffer, metadata, utf8: false, rowStart: 0, rowEnd: kept, onComplete: (rows) => read.push(rows) });
  return { columns, rows: read[0] ?? [], totalRows };
}

async function readTable(buffer: ArrayBuffer, limits: ImportLimits): Promise<ParquetTable> {
  const { parquetMetadata } = await import("hyparquet");
  return parquetTableOf(buffer, parquetMetadata(buffer), limits);
}

/** The reply's sentence about one sheet loaded from Parquet. */
function loadNote(sheet: string, table: ParquetTable, hasJsonText: boolean, limits: ImportLimits): string {
  const zoned = table.columns.some((column) => column.zoned) ? " Zoned timestamps are shown in UTC." : "";
  const nested = hasJsonText ? " Lists, structs and maps are kept as their JSON text." : "";
  const cut =
    table.rows.length < table.totalRows
      ? ` Only the first ${table.rows.length} of ${table.totalRows} rows were loaded: a sheet takes at most ${importLimitsText(limits)} from a file.`
      : "";
  return ` Sheet "${cutText(sheet)}" was loaded from Parquet: ${table.totalRows} rows, ${table.columns.length} columns, row 1 holding the column names.${zoned}${nested}${cut}`;
}

const isNested = (value: unknown): boolean => typeof value === "object" && value !== null && !(value instanceof Date) && !(value instanceof Uint8Array);

/** The cells of the Parquet file `file` holds in `buffer`, as sheet `sheet` takes them within `limits`, and the
 *  reply's sentence about them. */
export async function parquetSheetOf(
  buffer: ArrayBuffer,
  file: string,
  sheet: string,
  limits: ImportLimits,
): Promise<{ data: (SpreadsheetCell | null)[][]; note: string }> {
  const table = await readTable(buffer, limits).catch((error: unknown) => {
    throw new Error(parquetProblem(cutText(file), error), { cause: error });
  });
  const hasJsonText = table.rows.some((row) => row.some(isNested));
  return { data: parquetSheetData(table.columns, table.rows), note: loadNote(sheet, table, hasJsonText, limits) };
}

/** The sheets with each `parquet` sheet filled from its file, and the reply's sentences about them ("" for none).
 *  Anything that is not a `parquet` sheet is passed on as it is. */
export async function sheetsFromParquet(sheets: unknown[], artifacts: FileOps | null): Promise<{ sheets: unknown[]; note: string }> {
  return sheetsFrom(sheets, {
    key: "parquet",
    requestOf: parquetFileOf,
    load: async (file, name) => parquetSheetOf(await fileBytes(cutText(file), artifacts), file, name, IMPORT_LIMITS),
    more: (count) => ` ${count} more sheet(s) were loaded from Parquet.`,
  });
}
