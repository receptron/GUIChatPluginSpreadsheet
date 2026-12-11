// Sheets of a tool call that load their cells from CSV or TSV (`csv: { file | text, delimiter, … }`, with
// pandas-style reading options), turned into ordinary sheets before anything else reads the workbook,
// with the reply's sentences about each.

import type { FileOps } from "gui-chat-protocol";
import { isRecord } from "../engine/guards";
import { CSV_DELIMITERS, detectDelimiter, parseCommentedCsv, type CsvDelimiter } from "./csvParse";
import { csvSheetData, type CsvSheetData } from "./csvCells";
import { decodeCsvBytes, type DecodedCsv } from "./csvDecode";
import { csvLoadNote, type CsvLoad } from "./csvImportNote";
import { csvOptionsOf, textFromFirstRowTaken, type CsvOptions } from "./csvOptions";
import { csvRowsTaken, type TakenRows } from "./csvRowsTaken";
import { fieldCountMismatches } from "./csvFieldCounts";
import { DEFAULT_CSV_NUMBER_FORMAT, type CsvNumberFormat } from "./csvNumbers";
import { isArtifactsCsvPath, toArtifactsRelative } from "./paths";
import { withHolesAsNull } from "./sheetGuards";
import { cutText } from "./cutText";
import { sheetSentences } from "./listedFew";

/** The most cells a sheet takes from a CSV; rows past it are left out, and the reply says so. */
export const MAX_CSV_CELLS = 100_000;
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
  options: CsvOptions;
}

/** The reading options of `csv`, numbers in `fallback` unless it says otherwise; the sentence about a wrong one prefixed by the sheet's name. */
function optionsOf(csv: Record<string, unknown>, fail: (problem: string) => never, fallback: CsvNumberFormat): CsvOptions {
  try {
    return csvOptionsOf(csv, fallback);
  } catch (error) {
    return fail(error instanceof Error ? error.message : String(error));
  }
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
  if ((typeof file === "string") === (typeof text === "string")) fail("csv takes exactly one of file and text, as a string");
  if (delimiter !== undefined && !isDelimiter(delimiter)) fail(`csv.delimiter must be one of ${CSV_DELIMITERS.map((d) => JSON.stringify(d)).join(", ")}`);
  if (typeof text === "string" && csv["encoding"] !== undefined) fail("csv.encoding applies to csv.file only; csv.text is already text");
  return {
    sheet: name,
    file: typeof file === "string" ? file : null,
    text: typeof text === "string" ? text : null,
    delimiter: isDelimiter(delimiter) ? delimiter : null,
    options: optionsOf(csv, fail, fallback),
  };
}

const tooLarge = (what: string, bytes: number): Error => new Error(`${what} is ${bytes} bytes; a CSV import reads at most ${MAX_CSV_BYTES}`);

/** The bytes of a requested CSV file, read through `files.artifacts` within the size limit. */
async function fileBytes(file: string, artifacts: FileOps | null): Promise<Uint8Array> {
  if (!isArtifactsCsvPath(file)) throw new Error(`csv.file "${cutText(file)}" must be a .csv, .tsv or .txt file under artifacts/ in the workspace`);
  if (!artifacts) throw new Error(`This host does not provide files.artifacts, so csv.file "${cutText(file)}" cannot be read; give csv.text instead`);
  const relPath = toArtifactsRelative(file);
  if (!(await artifacts.exists(relPath))) throw new Error(`csv.file "${cutText(file)}" does not exist`);
  const { size } = await artifacts.stat(relPath);
  if (size > MAX_CSV_BYTES) throw tooLarge(cutText(file), size);
  const bytes = await artifacts.readBytes(relPath);
  if (bytes.length > MAX_CSV_BYTES) throw tooLarge(cutText(file), bytes.length);
  return bytes;
}

interface CsvSource {
  text: string;
  delimiter: CsvDelimiter;
  decoded: DecodedCsv | null;
}

/** The text a request reads, and how a file's bytes were decoded. */
async function textOf(request: CsvRequest, artifacts: FileOps | null): Promise<{ text: string; decoded: DecodedCsv | null }> {
  if (request.file === null) return { text: request.text ?? "", decoded: null };
  const decoded = decodeCsvBytes(await fileBytes(request.file, artifacts), request.options.encoding);
  return { text: decoded.text, decoded };
}

/** The text and delimiter a request reads. */
async function sourceOf(request: CsvRequest, artifacts: FileOps | null): Promise<CsvSource> {
  const { text, decoded } = await textOf(request, artifacts);
  if (text.length > MAX_CSV_BYTES) throw tooLarge(`The CSV of sheet "${cutText(request.sheet)}"`, text.length);
  const fallback =
    request.file !== null && TSV_FILE.test(request.file) ? "\t" : detectDelimiter(textFromFirstRowTaken(text, request.options), request.options.comment);
  const delimiter = request.delimiter ?? fallback;
  if (request.options.comment === delimiter) throw new Error(`Sheet "${cutText(request.sheet)}": csv.comment must differ from the delimiter`);
  return { text, delimiter, decoded };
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
  const { text, delimiter, decoded } = await sourceOf(request, artifacts);
  const parsed = parseCommentedCsv(text, delimiter, options.comment);
  const taken = csvRowsTaken(parsed, options);
  const header = options.header !== null;
  const loaded = csvSheetData(taken.rows, MAX_CSV_CELLS, { format: options.format, naValues: new Set(options.naValues), header });
  const note = csvLoadNote({
    sheet: request.sheet,
    delimiter,
    loaded,
    unclosedQuoteLine: parsed.unclosedQuoteLine,
    decoded,
    options,
    fileRows: parsed.rows.length,
    ...takenSaid(taken, loaded.keptRows, header),
    maxCells: MAX_CSV_CELLS,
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
