// Sheets of a tool call that load their cells from CSV or TSV (`csv: { file | text, delimiter, … }`, with
// pandas-style reading options), or from fixed-width text (`csv.fwf`, as pandas read_fwf reads it), turned into ordinary sheets before anything else reads the workbook,
// with the reply's sentences about each.

import type { FileOps } from "gui-chat-protocol";
import { isRecord } from "agentcalc/internal/guards";
import { CSV_DELIMITERS, parseCommentedCsv, type CsvDelimiter } from "./csvParse";
import { detectTakenDelimiter } from "./csvDetect";
import { csvSheetData, type CsvSheetData } from "./csvCells";
import { decodeCsvBytes, type DecodedCsv } from "./csvDecode";
import { csvLoadNote, type CsvLoad, type CsvReading } from "./csvImportNote";
import { fixedWidthLayoutOf, type FixedWidthLayout } from "./fixedWidthOptions";
import { fixedWidthRead, fixedWidthTaken } from "./fixedWidthRead";
import { csvOptionsOf, type CsvOptions } from "./csvOptions";
import { csvRowsTaken, type TakenRows } from "./csvRowsTaken";
import { fieldCountMismatches } from "./csvFieldCounts";
import { DEFAULT_CSV_NUMBER_FORMAT, type CsvNumberFormat } from "./csvNumbers";
import { isArtifactsCsvPath, toArtifactsRelative } from "./paths";
import { withHolesAsNull } from "./sheetGuards";
import { cutText } from "./cutText";
import { oneLineJson } from "./oneLineJson";
import { sheetSentences } from "./listedFew";
import { IMPORT_LIMITS, importLimitsText } from "./importCellBudget";
import { isOneStringSource } from "./sourceFields";

/** The largest CSV read, in megabytes; the text given is measured in UTF-16 code units. */
export const MAX_CSV_MB = 16;
const BYTES_PER_MB = 1024 * 1024;
const MAX_CSV_BYTES = MAX_CSV_MB * BYTES_PER_MB;

const TSV_FILE = /\.tsv$/i;

const isDelimiter = (value: unknown): value is CsvDelimiter => CSV_DELIMITERS.some((delimiter) => delimiter === value);

interface CsvRequest {
  sheet: string;
  file: string | null;
  text: string | null;
  delimiter: CsvDelimiter | null;
  /** The fixed-width columns asked for, or null for delimited text. */
  fixedWidth: FixedWidthLayout | null;
  options: CsvOptions;
}

/** What `read` gives, or the sentence about its problem passed to `fail`. */
function readOr<T>(read: () => T, fail: (problem: string) => never): T {
  try {
    return read();
  } catch (error) {
    return fail(error instanceof Error ? error.message : String(error));
  }
}

/** The fixed-width columns `csv.fwf` asks for (null for delimited text), the problem with them passed to `fail`. */
function fixedWidthOf(csv: Record<string, unknown>, fail: (problem: string) => never): FixedWidthLayout | null {
  if (csv["delimiter"] !== undefined && csv["fwf"] !== undefined) fail("csv.delimiter does not apply with csv.fwf, which reads columns by position");
  return readOr(() => fixedWidthLayoutOf(csv["fwf"]), fail);
}

/** What a sheet's `csv` asks for, or throws the sentence saying what is wrong with it. */
function csvRequestOf(sheet: Record<string, unknown>, name: string, fallback: CsvNumberFormat): CsvRequest {
  const csv = sheet["csv"];
  const fail = (problem: string): never => {
    throw new Error(`Sheet "${cutText(name)}": ${problem}`);
  };
  if (sheet["data"] !== undefined) fail("give data or csv, not both");
  if (!isRecord(csv)) return fail("csv must be { file } or { text }, with an optional delimiter");
  const [file, text, delimiter] = [csv["file"], csv["text"], csv["delimiter"]];
  if (!isOneStringSource(csv)) fail("csv takes exactly one of file and text, as a string");
  if (delimiter !== undefined && !isDelimiter(delimiter)) fail(`csv.delimiter must be one of ${CSV_DELIMITERS.map((d) => JSON.stringify(d)).join(", ")}`);
  if (typeof text === "string" && csv["encoding"] !== undefined) fail("csv.encoding applies to csv.file only; csv.text is already text");
  return {
    sheet: name,
    file: typeof file === "string" ? file : null,
    text: typeof text === "string" ? text : null,
    delimiter: isDelimiter(delimiter) ? delimiter : null,
    fixedWidth: fixedWidthOf(csv, fail),
    options: readOr(() => csvOptionsOf(csv, fallback), fail),
  };
}

const tooLarge = (what: string, bytes: number): Error => new Error(`${what} is ${bytes} bytes; a CSV import reads at most ${MAX_CSV_BYTES}`);

/** The bytes of a CSV file under artifacts/, within the size a CSV import reads; `label` names the argument in errors. */
export async function fileBytes(file: string, artifacts: FileOps | null, label = "csv.file"): Promise<Uint8Array> {
  if (!isArtifactsCsvPath(file)) throw new Error(`${label} ${oneLineJson(cutText(file))} must be a .csv, .tsv or .txt file under artifacts/ in the workspace`);
  if (!artifacts)
    throw new Error(`This host does not provide files.artifacts, so ${label} ${oneLineJson(cutText(file))} cannot be read; give csv.text instead`);
  const relPath = toArtifactsRelative(file);
  if (!(await artifacts.exists(relPath))) throw new Error(`${label} ${oneLineJson(cutText(file))} does not exist`);
  const { size } = await artifacts.stat(relPath);
  if (size > MAX_CSV_BYTES) throw tooLarge(oneLineJson(cutText(file)), size);
  const bytes = await artifacts.readBytes(relPath);
  if (bytes.length > MAX_CSV_BYTES) throw tooLarge(oneLineJson(cutText(file)), bytes.length);
  // A copy before anything else runs: a host may hand out a view into a buffer its next read, by any caller, reuses.
  return new Uint8Array(bytes);
}

/** A request's text split into rows, the rows the options take, and how it was split. */
interface SplitSource {
  parsed: { rows: string[][]; unclosedQuoteLine: number | null };
  taken: TakenRows;
  reading: CsvReading;
  decoded: DecodedCsv | null;
}

/** The text a request reads, and how a file's bytes were decoded. */
async function textOf(request: CsvRequest, artifacts: FileOps | null): Promise<{ text: string; decoded: DecodedCsv | null }> {
  if (request.file === null) return { text: request.text ?? "", decoded: null };
  const decoded = decodeCsvBytes(await fileBytes(request.file, artifacts), request.options.encoding);
  return { text: decoded.text, decoded };
}

/** `text` split at the request's delimiter, given or detected. */
function delimitedSplit(request: CsvRequest, text: string): Omit<SplitSource, "decoded"> {
  const fallback = request.file !== null && TSV_FILE.test(request.file) ? "\t" : detectTakenDelimiter(text, request.options);
  const delimiter = request.delimiter ?? fallback;
  if (request.options.comment === delimiter) throw new Error(`Sheet "${cutText(request.sheet)}": csv.comment must differ from the delimiter`);
  const parsed = parseCommentedCsv(text, delimiter, request.options.comment);
  return { parsed, taken: csvRowsTaken(parsed, request.options), reading: { delimiter } };
}

/** `text` split into the fixed-width columns `layout` gives or infers. */
function fixedWidthSplit(request: CsvRequest, layout: FixedWidthLayout, text: string): Omit<SplitSource, "decoded"> {
  const fail = (problem: string): never => {
    throw new Error(`Sheet "${cutText(request.sheet)}": ${problem}`);
  };
  const read = readOr(() => fixedWidthRead(text, layout, request.options), fail);
  const inferredFrom = layout.kind === "inferred" ? Math.min(layout.inferRows, Math.max(0, read.rows.length - request.options.skipRows)) : null;
  return { parsed: { rows: read.rows, unclosedQuoteLine: null }, taken: fixedWidthTaken(read, request.options), reading: { spans: read.spans, inferredFrom } };
}

/** The rows a request's text splits into, and how its file's bytes were decoded. */
async function splitSourceOf(request: CsvRequest, artifacts: FileOps | null): Promise<SplitSource> {
  const { text, decoded } = await textOf(request, artifacts);
  if (text.length > MAX_CSV_BYTES) throw tooLarge(`The CSV of sheet "${cutText(request.sheet)}"`, text.length);
  const split = request.fixedWidth === null ? delimitedSplit(request, text) : fixedWidthSplit(request, request.fixedWidth, text);
  return { ...split, decoded };
}

/** What the load note says about the rows taken, `keptRows` of them loaded. */
function takenSaid(
  taken: TakenRows,
  keptRows: number,
  header: boolean,
): Pick<CsvLoad, "fileRowOne" | "commentLines" | "footerRows" | "mismatches" | "width" | "dataFields"> {
  return {
    fileRowOne: taken.fileRows[0] ?? null,
    commentLines: taken.commentLines,
    footerRows: taken.footerRows,
    mismatches: fieldCountMismatches(taken, keptRows),
    width: taken.rows[0]?.length ?? 0,
    dataFields: taken.rows.slice(header ? 1 : 0, keptRows).flat(),
  };
}

/** A request's cells as the sheet takes them, and the reply's sentences about them. */
async function loadedCsv(request: CsvRequest, artifacts: FileOps | null): Promise<{ data: CsvSheetData["data"]; note: string }> {
  const { options } = request;
  const { parsed, taken, reading, decoded } = await splitSourceOf(request, artifacts);
  const header = options.header !== null;
  const loaded = csvSheetData(taken.rows, IMPORT_LIMITS, { format: options.format, naValues: new Set(options.naValues), header });
  const note = csvLoadNote({
    sheet: request.sheet,
    reading,
    loaded,
    unclosedQuoteLine: parsed.unclosedQuoteLine,
    decoded,
    options,
    fileRows: parsed.rows.length,
    ...takenSaid(taken, loaded.keptRows, header),
    limits: importLimitsText(),
  });
  return { data: loaded.data, note };
}

/** Where CSV files are read from, and the number format a workbook's locale gives them by default. */
interface CsvSources {
  artifacts: FileOps | null;
  numberFormat: CsvNumberFormat;
}

/** A sheet filled from its CSV, without the `csv` key, and the reply's sentence about it. */
async function loadedSheet(sheet: Record<string, unknown>, name: string, source: CsvSources): Promise<{ sheet: Record<string, unknown>; note: string }> {
  const { data, note } = await loadedCsv(csvRequestOf(sheet, name, source.numberFormat), source.artifacts);
  const rest = Object.fromEntries(Object.entries(sheet).filter(([key]) => key !== "csv"));
  return { sheet: { ...rest, data }, note };
}

/** The sheets with each `csv` sheet filled from its CSV, and the reply's sentences about them ("" for none).
 *  Anything that is not a `csv` sheet is passed on as it is, for the sheet checks to judge. */
export async function sheetsFromCsv(
  sheets: unknown[],
  artifacts: FileOps | null,
  numberFormat: CsvNumberFormat = DEFAULT_CSV_NUMBER_FORMAT,
): Promise<{ sheets: unknown[]; note: string }> {
  const loaded = await Promise.all(
    withHolesAsNull(sheets).map(async (sheet) => {
      if (!isRecord(sheet) || sheet["csv"] === undefined) return { sheet, note: "" };
      return loadedSheet(sheet, typeof sheet["name"] === "string" ? sheet["name"] : "", { artifacts, numberFormat });
    }),
  );
  return {
    sheets: loaded.map((entry) => entry.sheet),
    note: sheetSentences(
      loaded.map((entry) => entry.note),
      (count) => ` ${count} more sheet(s) were loaded from CSV.`,
    ),
  };
}
