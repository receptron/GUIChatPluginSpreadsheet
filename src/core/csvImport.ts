// Sheets of a tool call that load their cells from CSV or TSV (`csv: { file | text, delimiter }`), turned
// into ordinary sheets before anything else reads the workbook, with the reply's sentence about each.

import type { FileOps } from "gui-chat-protocol";
import { isRecord } from "../engine/guards";
import { CSV_DELIMITERS, detectDelimiter, parseCsv, type CsvDelimiter } from "./csvParse";
import { csvSheetData } from "./csvCells";
import { isArtifactsCsvPath, toArtifactsRelative } from "./paths";
import { withHolesAsNull } from "./sheetGuards";
import { cutText } from "./cutText";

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
}

/** What a sheet's `csv` asks for, or throws the sentence saying what is wrong with it. */
function csvRequestOf(sheet: Record<string, unknown>, name: string): CsvRequest {
  const csv = sheet["csv"];
  const fail = (problem: string): never => {
    throw new Error(`Sheet "${cutText(name)}": ${problem}`);
  };
  if (sheet["data"] !== undefined) fail("give data or csv, not both");
  if (!isRecord(csv)) return fail("csv must be { file } or { text }, with an optional delimiter");
  const [file, text, delimiter] = [csv["file"], csv["text"], csv["delimiter"]];
  if ((typeof file === "string") === (typeof text === "string")) fail("csv takes exactly one of file and text, as a string");
  if (delimiter !== undefined && !isDelimiter(delimiter)) fail(`csv.delimiter must be one of ${CSV_DELIMITERS.map((d) => JSON.stringify(d)).join(", ")}`);
  return {
    sheet: name,
    file: typeof file === "string" ? file : null,
    text: typeof text === "string" ? text : null,
    delimiter: isDelimiter(delimiter) ? delimiter : null,
  };
}

const tooLarge = (what: string, bytes: number): Error => new Error(`${what} is ${bytes} bytes; a CSV import reads at most ${MAX_CSV_BYTES}`);

/** The text of a requested CSV file, read through `files.artifacts`. */
async function fileText(file: string, artifacts: FileOps | null): Promise<string> {
  if (!isArtifactsCsvPath(file)) throw new Error(`csv.file "${cutText(file)}" must be a .csv, .tsv or .txt file under artifacts/ in the workspace`);
  if (!artifacts) throw new Error(`This host does not provide files.artifacts, so csv.file "${cutText(file)}" cannot be read; give csv.text instead`);
  const relPath = toArtifactsRelative(file);
  if (!(await artifacts.exists(relPath))) throw new Error(`csv.file "${cutText(file)}" does not exist`);
  const { size } = await artifacts.stat(relPath);
  if (size > MAX_CSV_BYTES) throw tooLarge(cutText(file), size);
  return artifacts.read(relPath);
}

/** The text and delimiter a request reads. */
async function sourceOf(request: CsvRequest, artifacts: FileOps | null): Promise<{ text: string; delimiter: CsvDelimiter }> {
  const text = request.file === null ? (request.text ?? "") : await fileText(request.file, artifacts);
  if (text.length > MAX_CSV_BYTES) throw tooLarge(`The CSV of sheet "${cutText(request.sheet)}"`, text.length);
  const fallback = request.file !== null && TSV_FILE.test(request.file) ? "\t" : detectDelimiter(text);
  return { text, delimiter: request.delimiter ?? fallback };
}

const DELIMITER_NAMES: Readonly<Record<CsvDelimiter, string>> = { ",": "comma", "\t": "tab", ";": "semicolon", "|": "vertical bar" };

/** The reply's sentence about one loaded sheet. */
function loadedNote(sheet: string, delimiter: CsvDelimiter, loaded: ReturnType<typeof csvSheetData>, unclosedQuoteLine: number | null): string {
  const columns = Math.max(0, ...loaded.data.map((row) => row.length));
  const sentences = [
    ` Sheet "${cutText(sheet)}" was loaded from CSV (${DELIMITER_NAMES[delimiter]}-separated): ${loaded.keptRows} rows, ${columns} columns, row 1 as written.`,
  ];
  if (loaded.totalRows === 0) sentences.push(" The CSV was empty.");
  if (loaded.keptRows < loaded.totalRows) {
    sentences.push(` Only the first ${loaded.keptRows} of its ${loaded.totalRows} rows were loaded: a sheet takes at most ${MAX_CSV_CELLS} cells from a CSV.`);
  }
  if (unclosedQuoteLine !== null) sentences.push(` A quote opened on line ${unclosedQuoteLine} is never closed, so the rest of the file is one field.`);
  return sentences.join("");
}

/** A sheet filled from its CSV, without the `csv` key, and the reply's sentence about it. */
async function loadedSheet(sheet: Record<string, unknown>, name: string, artifacts: FileOps | null): Promise<{ sheet: Record<string, unknown>; note: string }> {
  const request = csvRequestOf(sheet, name);
  const { text, delimiter } = await sourceOf(request, artifacts);
  const parsed = parseCsv(text, delimiter);
  const loaded = csvSheetData(parsed.rows, MAX_CSV_CELLS);
  const rest = Object.fromEntries(Object.entries(sheet).filter(([key]) => key !== "csv"));
  return { sheet: { ...rest, data: loaded.data }, note: loadedNote(name, delimiter, loaded, parsed.unclosedQuoteLine) };
}

/** The sheets with each `csv` sheet filled from its CSV, and the reply's sentences about them ("" for none).
 *  Anything that is not a `csv` sheet is passed on as it is, for the sheet checks to judge. */
export async function sheetsFromCsv(sheets: unknown[], artifacts: FileOps | null): Promise<{ sheets: unknown[]; note: string }> {
  const loaded = await Promise.all(
    withHolesAsNull(sheets).map(async (sheet) => {
      if (!isRecord(sheet) || sheet["csv"] === undefined) return { sheet, note: "" };
      return loadedSheet(sheet, typeof sheet["name"] === "string" ? sheet["name"] : "", artifacts);
    }),
  );
  return { sheets: loaded.map((entry) => entry.sheet), note: loaded.map((entry) => entry.note).join("") };
}
