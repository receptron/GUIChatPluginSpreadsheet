// The tool's `data` argument (Revision 25): import a CSV with a first reading of it, show a dataset's description, or
// list the descriptions in a folder. Answered before any workbook is made, as `help` is; it makes none.

import type { FileOps, DataRef, DataRefUse } from "gui-chat-protocol";
import { fileBytes } from "./csvImport";
import { csvDataDraft } from "./csvDataDraft";
import { cutText } from "./cutText";
import { isArtifactsCsvPath } from "./paths";
import { oneLineJson, oneLineText } from "./oneLineJson";
import { describeForModel } from "./dataDescription/describeForModel";
import { isDataRef, isRandomUuid } from "./dataDescription/guards";
import { importData } from "./dataDescription/importData";
import { requireWriteIf } from "./dataDescription/writeIf";
import { listDescriptions } from "./dataDescription/listDescriptions";
import { findDescription, readVerified } from "./dataDescription/readVerified";
import { errorMessage, isRecord } from "agentcalc/internal/guards";
import { checkTable1Cells } from "./table1Cells";

/** Where an imported file and its description are made. */
export const DATA_DIR = "artifacts/data";
/** The most a description shown to the model may take. */
export const DATA_VIEW_MAX_CHARS = 4000;

const DATA_INSTRUCTIONS =
  "No spreadsheet was made. Tell the user what the description says and ask them to confirm what is inferred (the header row, each column's role, type and unit) before relying on it. Their answers cannot be recorded in the description yet: keep them in mind for this work, and say which parts are still inferred.";

// The bounds assume file names of at most 255 characters, as common file systems keep them; then every ref and cursor a
// listing of an accepted folder gives is within the path bound, and can be used again.
/** Longer folders are refused, so a reply naming one, or a path in it, stays bounded. */
const MAX_FOLDER_CHARS = 1024;
/** A file name's usual limit on disk. */
const MAX_NAME_CHARS = 255;
/** Room after a name: a free name's " (n)", a description's suffix. */
const NAME_ROOM_CHARS = 64;
/** The longest path a dataset in an accepted folder has, so any ref a listing or an import gives can be shown, and the
 *  longest cursor a listing gives. */
const MAX_REF_PATH_CHARS = MAX_FOLDER_CHARS + 1 + MAX_NAME_CHARS + NAME_ROOM_CHARS;

/** The most UTF-16 units of a failure's text an error passes on; the rest is cut. Above the longest the tool itself
 *  writes (a ref at the path bound), so a refusal's ref stays whole. */
const MAX_ERROR_UNITS = 12_000;
const HIGH_SURROGATE = /[\uD800-\uDBFF]$/;

/** A listing page's entries at most, and its characters as one line: the library's own defaults. */
const LIST_LIMIT = 20;
const LIST_MAX_CHARS = 8000;

const NOT_FRESH_INSTRUCTIONS =
  "No spreadsheet was made. The data no longer matches its description, or cannot be checked: tell the user what the state line says, and do not ask them about the reading or rely on it until the data is described again.";

const LIST_INSTRUCTIONS =
  'No spreadsheet was made. To read one, call with data {"show": {"id": …, "path": …}} using an entry\'s ref; "next", when not null, is the cursor of the next page.';

/** What a `data` call answers: the text for the model, how to use it, and the datasets it read or produced. */
export interface DataAnswer {
  message: string;
  instructions: string;
  dataRefs?: DataRefUse[];
}

/** Which part of a description a `show` asks for, and where in its first reading it starts. */
interface ShowWindow {
  part?: string;
  fieldOffset?: number;
  excludeOffset?: number;
}

interface ImportRequest {
  kind: "import";
  file: string;
}

interface ShowRequest extends ShowWindow {
  kind: "show";
  ref: DataRef;
}

interface ListRequest {
  kind: "list";
  dir: string;
  cursor?: string;
}

type DataRequest = ImportRequest | ShowRequest | ListRequest;

const ACTIONS = ["import", "show", "list"] as const;

const optionalText = (value: unknown, at: string): string | undefined => {
  if (value === undefined) return undefined;
  if (typeof value !== "string") throw new TypeError(`data.${at} must be a string`);
  return value;
};

/** `show[name]` when it is a whole number from 0, or absent. */
function showOffset(show: Record<string, unknown>, name: "fieldOffset" | "excludeOffset"): ShowWindow {
  const offset = show[name];
  if (offset === undefined) return {};
  if (!(typeof offset === "number" && Number.isSafeInteger(offset) && offset >= 0)) throw new TypeError(`data.show.${name} must be a whole number from 0`);
  return { [name]: offset };
}

function showRequest(show: Record<string, unknown>): DataRequest {
  if (typeof show["path"] === "string") boundedPath(show["path"], "show.path");
  const ref = { id: show["id"], path: show["path"] };
  if (!isDataRef(ref)) throw new TypeError('data.show needs the dataset\'s "id" and "path", as an import or a list gave them');
  const offsets = { ...showOffset(show, "fieldOffset"), ...showOffset(show, "excludeOffset") };
  const part = show["part"];
  if (part !== undefined && !isRandomUuid(part)) throw new TypeError("data.show.part must be a part id, as the description gives it");
  return { kind: "show", ref, ...(part === undefined ? {} : { part }), ...offsets };
}

/** `path`, refused when longer than `most`, so every reply naming it in full stays bounded. */
function boundedPath(path: string, label: string, most = MAX_REF_PATH_CHARS): string {
  if (path.length > most) throw new RangeError(`data.${label} is longer than ${most} characters`);
  return path;
}

/** The one action a `data` argument asks for, or why it is not one. */
export function dataRequest(raw: unknown): DataRequest {
  if (!isRecord(raw)) throw new TypeError('data must be an object such as {"import": "artifacts/uploads/sales.csv"}');
  const asked = ACTIONS.filter((action) => raw[action] !== undefined);
  if (asked.length !== 1) throw new TypeError(`data must ask for exactly one of ${ACTIONS.join(", ")}`);
  if (raw["import"] !== undefined) return { kind: "import", file: boundedPath(optionalText(raw["import"], "import") ?? "", "import") };
  if (raw["list"] !== undefined) {
    const cursor = optionalText(raw["cursor"], "cursor");
    const dir = boundedPath(optionalText(raw["list"], "list") ?? "", "list", MAX_FOLDER_CHARS);
    return { kind: "list", dir, ...(cursor === undefined ? {} : { cursor: boundedPath(cursor, "cursor") }) };
  }
  if (!isRecord(raw["show"])) throw new TypeError("data.show must be an object");
  return showRequest(raw["show"]);
}

/** A path the caller gave, as a reply names it: cut, quoted, and on one line. */
const named = (path: string): string => oneLineJson(cutText(path));

const windowOf = ({ part, fieldOffset, excludeOffset }: ShowWindow): ShowWindow => ({
  ...(part === undefined ? {} : { part }),
  ...(fieldOffset === undefined ? {} : { fieldOffset }),
  ...(excludeOffset === undefined ? {} : { excludeOffset }),
});

/** A dataset's ref in full (the description text cuts long strings), its description, and what the model may do next. */
async function shown(artifacts: FileOps, ref: DataRef, window: ShowWindow = {}): Promise<DataAnswer> {
  const verified = await readVerified(artifacts, ref, checkTable1Cells);
  const view = describeForModel(verified, { maxChars: DATA_VIEW_MAX_CHARS, ...window });
  const instructions = verified.result.state === "fresh" ? DATA_INSTRUCTIONS : NOT_FRESH_INSTRUCTIONS;
  return { message: `Dataset ref ${oneLineJson({ id: ref.id, path: ref.path })}\n${view.text}`, instructions, dataRefs: [{ ref, use: "input" }] };
}

/** A file that is already a dataset is shown, not imported again: a copy would drop what its description says,
 *  its restrictions among it. A user file that only shares the description's name does not count. */
async function requireNotDataset(artifacts: FileOps, file: string): Promise<void> {
  const found = await findDescription(artifacts, file);
  if (found.kind === "valid") {
    const ref = { id: found.description.id, path: file };
    if (!isDataRef(ref))
      throw new Error(
        `data.import ${named(file)} is already a dataset, at a path data.show does not take: move it and its description to a canonical path under artifacts/ and show it there`,
      );
    throw new Error(`data.import ${named(file)} is already a dataset with a description: call data.show with ${oneLineJson(ref)} instead`);
  }
  if (found.kind === "unusable") throw new Error(`data.import ${named(file)} has a description that cannot be used; it is left as it is`);
}

/** The file's name, short enough that the dataset's path, and so the reply naming it, stays bounded. */
function importName(file: string): string {
  const name = file.split("/").at(-1) ?? file;
  if (name.length > MAX_NAME_CHARS) throw new RangeError(`data.import ${named(file)}: its name is longer than ${MAX_NAME_CHARS} characters`);
  return name;
}

async function imported(artifacts: FileOps, file: string): Promise<DataAnswer> {
  requireWriteIf(artifacts);
  const name = importName(file);
  // Checked before the read as well as after: a dataset moved away while it is read is still refused.
  if (isArtifactsCsvPath(file)) await requireNotDataset(artifacts, file);
  const bytes = await fileBytes(file, artifacts, "data.import");
  await requireNotDataset(artifacts, file);
  const draft = csvDataDraft(bytes, name, crypto.randomUUID());
  if (draft === null) throw new Error(`data.import ${named(file)} holds no record to describe`);
  const { ref } = await importData(artifacts, DATA_DIR, name, bytes, draft, checkTable1Cells);
  const answer = await shown(artifacts, ref);
  const message = `Imported ${named(file)} with a first reading of it, none of it confirmed yet.\n${answer.message}`;
  return { ...answer, message, dataRefs: [{ ref, use: "output" }] };
}

/** One page of `dir` as the reply shows it: one line of JSON within the page budget. Escaping a name's line breaks
 *  lengthens it after the library fitted the page, so a page that grew past the budget is asked for again with fewer
 *  entries, down to the one entry a page always holds. */
async function listedPage(artifacts: FileOps, dir: string, cursor: string | undefined, limit = LIST_LIMIT): Promise<string> {
  const page = await listDescriptions(artifacts, dir, { limit, ...(cursor === undefined ? {} : { cursor }) });
  const line = oneLineJson(page);
  if (line.length <= LIST_MAX_CHARS || page.entries.length <= 1) return line;
  return listedPage(artifacts, dir, cursor, Math.floor(page.entries.length / 2));
}

async function answered(request: DataRequest, artifacts: FileOps): Promise<DataAnswer> {
  if (request.kind === "import") return imported(artifacts, request.file);
  if (request.kind === "show") {
    return shown(artifacts, request.ref, windowOf(request));
  }
  const page = await listedPage(artifacts, request.dir, request.cursor);
  return { message: `Descriptions in ${named(request.dir)}, as one line of JSON:\n${page}`, instructions: LIST_INSTRUCTIONS };
}

/** The answer to a `data` argument. Needs the host's `files.artifacts`; an import also needs its conditional write. Its
 *  errors, the library's among them, are on one line, so no name they repeat reads as a line of its own. */
export async function executeData(raw: unknown, artifacts: FileOps | null): Promise<DataAnswer> {
  try {
    return await answeredRequest(raw, artifacts);
  } catch (error) {
    throw onOneLine(error);
  }
}

const UNREADABLE = "the call failed without a readable message";

/** The string text of a failure: itself, or the `message` or `details` `errorMessage` reads; anything else (an array,
 *  a buffer, an object without either) is not stringified, since a host may reject with something of any size. */
function failureText(error: unknown): string {
  try {
    const text: unknown = typeof error === "string" ? error : errorMessage(error, UNREADABLE);
    return typeof text === "string" && text !== "" ? text : UNREADABLE;
  } catch {
    return UNREADABLE;
  }
}

/** `text` up to the error bound, by a slice that never reads past it, no surrogate pair split. */
function boundedText(text: string): string {
  if (text.length <= MAX_ERROR_UNITS) return text;
  const kept = text.slice(0, MAX_ERROR_UNITS).replace(HIGH_SURROGATE, "");
  return `${kept}… [${text.length - kept.length} more UTF-16 units]`;
}

/** Every failure of a data call, whatever made it and whatever its shape, reaches the caller as a new Error whose
 *  message is its text, cut and escaped; the failure itself is its cause. Checking shapes to let some pass as they
 *  are was tried, and each round found another shape a caller renders unbounded. */
function onOneLine(error: unknown): Error {
  return new Error(oneLineText(boundedText(failureText(error))), { cause: error });
}

async function answeredRequest(raw: unknown, artifacts: FileOps | null): Promise<DataAnswer> {
  const request = dataRequest(raw);
  if (artifacts === null) throw new Error("This host does not provide files.artifacts, so data cannot read or describe files");
  return answered(request, artifacts);
}
