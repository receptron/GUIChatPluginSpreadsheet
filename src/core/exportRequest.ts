// A call's `export`: the files to write once the workbook is made or edited, an .xlsx or .ods for the whole workbook, or a
// .csv, a .json or a .jsonl / .ndjson (JSON Lines) for one sheet, each under artifacts/ as the files a call reads are. Read before anything is written, so a
// wrong entry writes nothing. Pure.

import { isRecord } from "agentcalc/internal/guards";
import { describeValue } from "./askedRequests";
import { cutText } from "./cutText";
import { isArtifactsExportPath } from "./paths";

export type ExportFormat = "xlsx" | "ods" | "csv" | "json" | "jsonl";

export interface ExportRequest {
  file: string;
  format: ExportFormat;
  /** The sheet a .csv or JSON file writes, as the call names it; null for an .xlsx or .ods, or a file of the only sheet. */
  sheet: string | null;
}

/** The most files one call writes. */
export const MAX_EXPORTS = 8;

const EXTENSION_FORMATS: readonly (readonly [RegExp, ExportFormat])[] = [
  [/\.xlsx$/i, "xlsx"],
  [/\.ods$/i, "ods"],
  [/\.json$/i, "json"],
  [/\.(?:jsonl|ndjson)$/i, "jsonl"],
];
const ENTRY_KEYS: ReadonlySet<string> = new Set(["file", "sheet"]);
const ENTRY_SHAPE = '{"file": "artifacts/out/report.xlsx"} or {"file": "artifacts/out/clean.csv", "sheet": "Clean"}';

/** Whether a file of `format` holds the whole workbook rather than one sheet. */
export const isWholeWorkbook = (format: ExportFormat): boolean => format === "xlsx" || format === "ods";

const formatOf = (file: string): ExportFormat => EXTENSION_FORMATS.find(([extension]) => extension.test(file))?.[1] ?? "csv";

/** The problem with an entry's keys and file, or null. */
function entryProblem(entry: Record<string, unknown>): string | null {
  const unknownKey = Object.keys(entry).find((key) => !ENTRY_KEYS.has(key));
  if (unknownKey !== undefined) return `takes only file and sheet, not ${cutText(unknownKey)}`;
  const file = entry["file"];
  if (typeof file !== "string") return `file is ${describeValue(file)}, not a path`;
  if (!isArtifactsExportPath(file))
    return `file "${cutText(file)}" must be an .xlsx, .ods, .csv, .json, .jsonl or .ndjson file under artifacts/ in the workspace, with no "." or ".." folder (and a JSON file not in artifacts/spreadsheets/, where saved workbooks are kept)`;
  const sheet = entry["sheet"];
  if (sheet !== undefined && typeof sheet !== "string") return `sheet is ${describeValue(sheet)}, not a sheet name`;
  if (sheet !== undefined && isWholeWorkbook(formatOf(file)))
    return `an .${formatOf(file)} file holds the whole workbook, so it takes no sheet (sheet is for a .csv or JSON file)`;
  return null;
}

/** One entry of `export`, or throws the sentence saying what is wrong with it. */
function exportEntry(entry: unknown, index: number): ExportRequest {
  const where = `export entry ${index + 1}`;
  if (!isRecord(entry)) throw new Error(`${where} is ${describeValue(entry)}; each entry is ${ENTRY_SHAPE}`);
  const problem = entryProblem(entry);
  if (problem !== null) throw new Error(`${where}: ${problem}`);
  const [file, sheet] = [String(entry["file"]), entry["sheet"]];
  return { file, format: formatOf(file), sheet: typeof sheet === "string" ? sheet : null };
}

/** The first file named twice, compared in one Unicode form and without case, since a workspace's disk may tell
 *  neither apart; null for none. */
function repeatedFile(requests: readonly ExportRequest[]): string | null {
  const folded = requests.map(({ file }) => file.normalize("NFC").toLowerCase());
  return requests.find((_, index) => folded.indexOf(folded[index] ?? "") !== index)?.file ?? null;
}

/** The files `raw` asks to write (none when it is left out), or throws the sentence saying what is wrong. */
export function exportRequests(raw: unknown): ExportRequest[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw) || raw.length === 0) throw new Error(`export must be a list of files to write, each ${ENTRY_SHAPE}`);
  if (raw.length > MAX_EXPORTS) throw new Error(`export lists ${raw.length} files; a call writes at most ${MAX_EXPORTS}`);
  const requests = Array.from(raw, exportEntry);
  const repeated = repeatedFile(requests);
  if (repeated !== null) throw new Error(`export names "${cutText(repeated)}" more than once`);
  return requests;
}
