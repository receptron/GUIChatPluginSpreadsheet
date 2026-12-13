// Sheets of a tool call that load their cells from JSON or JSON Lines (`json: { file | text, lines, sep, maxLevel }`),
// flattened as pandas `json_normalize` flattens records, turned into ordinary sheets before anything else reads the
// workbook, with the reply's sentences about each. Bounded as the CSV import is: the bytes read and the cells loaded.

import type { FileOps } from "gui-chat-protocol";
import { isRecord } from "agentcalc/internal/guards";
import { MAX_CSV_MB } from "./csvImport";
import { IMPORT_LIMITS, importLimitsText } from "./importCellBudget";
import { cutText } from "./cutText";
import { jsonRecords } from "./jsonRecords";
import { normalizedTable } from "./jsonNormalize";
import { jsonSheetData, type JsonSheetData } from "./jsonCells";
import { jsonRequestOf, type JsonRequest } from "./jsonRequest";
import { isArtifactsJsonPath, toArtifactsRelative } from "./paths";
import { withHolesAsNull } from "./sheetGuards";
import { sheetSentences } from "./listedFew";

const BYTES_PER_MB = 1024 * 1024;
/** The largest JSON read, in bytes; the text given is measured in UTF-16 code units. */
const MAX_JSON_BYTES = MAX_CSV_MB * BYTES_PER_MB;

const tooLarge = (what: string, size: number): Error => new Error(`${what} is ${size} bytes; a JSON import reads at most ${MAX_JSON_BYTES}`);

/** The text of a requested JSON file, read through `files.artifacts` within the size limit, as UTF-8 (RFC 8259). */
async function fileText(file: string, artifacts: FileOps | null): Promise<string> {
  if (!isArtifactsJsonPath(file)) throw new Error(`json.file "${cutText(file)}" must be a .json, .jsonl or .ndjson file under artifacts/ in the workspace`);
  if (!artifacts) throw new Error(`This host does not provide files.artifacts, so json.file "${cutText(file)}" cannot be read; give json.text instead`);
  const relPath = toArtifactsRelative(file);
  if (!(await artifacts.exists(relPath))) throw new Error(`json.file "${cutText(file)}" does not exist`);
  const { size } = await artifacts.stat(relPath);
  if (size > MAX_JSON_BYTES) throw tooLarge(cutText(file), size);
  const bytes = await artifacts.readBytes(relPath);
  if (bytes.length > MAX_JSON_BYTES) throw tooLarge(cutText(file), bytes.length);
  return new TextDecoder("utf-8").decode(bytes);
}

/** The text a request reads, within the size limit. */
async function textOf(request: JsonRequest, artifacts: FileOps | null): Promise<string> {
  const text = request.file === null ? (request.text ?? "") : await fileText(request.file, artifacts);
  if (text.length > MAX_JSON_BYTES) throw tooLarge(`The JSON of sheet "${cutText(request.sheet)}"`, text.length);
  return text;
}

/** The reply's sentence about one sheet loaded from JSON. */
function loadNote(request: JsonRequest, loaded: JsonSheetData, columns: number): string {
  const kind = request.lines ? "JSON Lines" : "JSON";
  const nested = ` (nested keys joined with ${JSON.stringify(request.options.sep)})`;
  const lists = loaded.hasJsonText ? " Lists, and objects past the levels flattened, are kept as their JSON text." : "";
  const cut =
    loaded.keptRecords < loaded.totalRecords
      ? ` Only the first ${loaded.keptRecords} of ${loaded.totalRecords} records were loaded: a sheet takes at most ${importLimitsText()} from a file.`
      : "";
  return ` Sheet "${cutText(request.sheet)}" was loaded from ${kind}: ${loaded.totalRecords} records, ${columns} columns, row 1 holding the column names${nested}.${lists}${cut}`;
}

/** A request's cells as the sheet takes them, and the reply's sentence about them. */
async function loadedJson(request: JsonRequest, artifacts: FileOps | null): Promise<{ data: JsonSheetData["data"]; note: string }> {
  const records = jsonRecords(await textOf(request, artifacts), request.lines);
  const table = normalizedTable(records, request.options);
  const loaded = jsonSheetData(table, IMPORT_LIMITS);
  return { data: loaded.data, note: loadNote(request, loaded, table.columns.length) };
}

/** A sheet filled from its JSON, without the `json` key, and the reply's sentence about it; a problem names the sheet. */
async function loadedSheet(sheet: Record<string, unknown>, name: string, artifacts: FileOps | null): Promise<{ sheet: Record<string, unknown>; note: string }> {
  const request = jsonRequestOf(sheet, name);
  try {
    const { data, note } = await loadedJson(request, artifacts);
    const rest = Object.fromEntries(Object.entries(sheet).filter(([key]) => key !== "json"));
    return { sheet: { ...rest, data }, note };
  } catch (error) {
    throw new Error(`Sheet "${cutText(name)}": ${error instanceof Error ? error.message : String(error)}`, { cause: error });
  }
}

/** The sheets with each `json` sheet filled from its JSON, and the reply's sentences about them ("" for none).
 *  Anything that is not a `json` sheet is passed on as it is. */
export async function sheetsFromJson(sheets: unknown[], artifacts: FileOps | null): Promise<{ sheets: unknown[]; note: string }> {
  const loaded = await Promise.all(
    withHolesAsNull(sheets).map(async (sheet) => {
      if (!isRecord(sheet) || sheet["json"] === undefined) return { sheet, note: "" };
      return loadedSheet(sheet, typeof sheet["name"] === "string" ? sheet["name"] : "", artifacts);
    }),
  );
  return {
    sheets: loaded.map((entry) => entry.sheet),
    note: sheetSentences(
      loaded.map((entry) => entry.note),
      (count) => ` ${count} more sheet(s) were loaded from JSON.`,
    ),
  };
}
