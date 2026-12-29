// The tool's `data` argument (Revision 25): import a CSV with a first reading of it, show a dataset's description, or
// list the descriptions in a folder. Answered before any workbook is made, as `help` is; it makes none.

import type { FileOps } from "gui-chat-protocol";
import { fileBytes } from "./csvImport";
import { csvDataDraft } from "./csvDataDraft";
import { cutText } from "./cutText";
import { describeForModel } from "./dataDescription/describeForModel";
import { isDataRef } from "./dataDescription/guards";
import { importData } from "./dataDescription/importData";
import { requireWriteIf } from "./dataDescription/writeIf";
import { listDescriptions } from "./dataDescription/listDescriptions";
import { findDescription, readVerified } from "./dataDescription/readVerified";
import type { DataRef } from "./dataDescription/types";
import { isRecord } from "agentcalc/internal/guards";
import { checkTable1Cells } from "./table1Cells";

/** Where an imported file and its description are made. */
export const DATA_DIR = "artifacts/data";
/** The most a description shown to the model may take. */
export const DATA_VIEW_MAX_CHARS = 4000;

const DATA_INSTRUCTIONS =
  "No spreadsheet was made. Tell the user what the description says and ask them to confirm what is inferred (the header row, each column's role, type and unit) before relying on it. Their answers cannot be recorded in the description yet: keep them in mind for this work, and say which parts are still inferred.";

/** Longer paths are refused, so a reply that names a dataset's path in full stays bounded. */
const MAX_REF_PATH_CHARS = 1024;
/** A file name's usual limit on disk. */
const MAX_NAME_CHARS = 255;

const NOT_FRESH_INSTRUCTIONS =
  "No spreadsheet was made. The data no longer matches its description, or cannot be checked: tell the user what the state line says, and do not ask them about the reading or rely on it until the data is described again.";

const LIST_INSTRUCTIONS =
  'No spreadsheet was made. To read one, call with data {"show": {"id": …, "path": …}} using an entry\'s ref; "next", when not null, is the cursor of the next page.';

/** What a `data` call answers: the text for the model, and how to use it. */
export interface DataAnswer {
  message: string;
  instructions: string;
}

type DataRequest =
  { kind: "import"; file: string } | { kind: "show"; ref: DataRef; part?: string; fieldOffset?: number } | { kind: "list"; dir: string; cursor?: string };

const ACTIONS = ["import", "show", "list"] as const;

const optionalText = (value: unknown, at: string): string | undefined => {
  if (value === undefined) return undefined;
  if (typeof value !== "string") throw new TypeError(`data.${at} must be a string`);
  return value;
};

function showRequest(show: Record<string, unknown>): DataRequest {
  const ref = { id: show["id"], path: show["path"] };
  if (!isDataRef(ref)) throw new TypeError('data.show needs the dataset\'s "id" and "path", as an import or a list gave them');
  boundedPath(ref.path, "show.path");
  const offset = show["fieldOffset"];
  if (offset !== undefined && !(typeof offset === "number" && Number.isSafeInteger(offset) && offset >= 0))
    throw new TypeError("data.show.fieldOffset must be a whole number from 0");
  const part = optionalText(show["part"], "show.part");
  return { kind: "show", ref, ...(part === undefined ? {} : { part }), ...(offset === undefined ? {} : { fieldOffset: offset }) };
}

/** `path`, refused when longer than a dataset's path may be, so every reply naming it in full stays bounded. */
function boundedPath(path: string, label: string): string {
  if (path.length > MAX_REF_PATH_CHARS) throw new RangeError(`data.${label} is longer than ${MAX_REF_PATH_CHARS} characters`);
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
    const dir = boundedPath(optionalText(raw["list"], "list") ?? "", "list");
    return { kind: "list", dir, ...(cursor === undefined ? {} : { cursor: boundedPath(cursor, "cursor") }) };
  }
  if (!isRecord(raw["show"])) throw new TypeError("data.show must be an object");
  return showRequest(raw["show"]);
}

/** A dataset's ref in full (the description text cuts long strings), its description, and what the model may do next. */
async function shown(artifacts: FileOps, ref: DataRef, window: { part?: string; fieldOffset?: number } = {}): Promise<DataAnswer> {
  const verified = await readVerified(artifacts, ref, checkTable1Cells);
  const view = describeForModel(verified, { maxChars: DATA_VIEW_MAX_CHARS, ...window });
  const instructions = verified.result.state === "fresh" ? DATA_INSTRUCTIONS : NOT_FRESH_INSTRUCTIONS;
  return { message: `Dataset ref ${JSON.stringify({ id: ref.id, path: ref.path })}\n${view.text}`, instructions };
}

/** A file that is already a dataset is shown, not imported again: a copy would drop what its description says,
 *  its restrictions among it. A user file that only shares the description's name does not count. */
async function requireNotDataset(artifacts: FileOps, file: string): Promise<void> {
  const found = await findDescription(artifacts, file);
  if (found.kind === "valid") {
    const ref = JSON.stringify({ id: found.description.id, path: file });
    throw new Error(`data.import "${cutText(file)}" is already a dataset with a description: call data.show with ${ref} instead`);
  }
  if (found.kind === "unusable") throw new Error(`data.import "${cutText(file)}" has a description that cannot be used; it is left as it is`);
}

/** The file's name, short enough that the dataset's path, and so the reply naming it, stays bounded. */
function importName(file: string): string {
  const name = file.split("/").at(-1) ?? file;
  if (name.length > MAX_NAME_CHARS) throw new RangeError(`data.import "${cutText(file)}": its name is longer than ${MAX_NAME_CHARS} characters`);
  return name;
}

async function imported(artifacts: FileOps, file: string): Promise<DataAnswer> {
  requireWriteIf(artifacts);
  const bytes = await fileBytes(file, artifacts, "data.import");
  const name = importName(file);
  await requireNotDataset(artifacts, file);
  const draft = csvDataDraft(bytes, name, crypto.randomUUID());
  if (draft === null) throw new Error(`data.import "${cutText(file)}" holds no record to describe`);
  const { ref } = await importData(artifacts, DATA_DIR, name, bytes, draft, checkTable1Cells);
  const answer = await shown(artifacts, ref);
  return { ...answer, message: `Imported ${cutText(file)} with a first reading of it, none of it confirmed yet.\n${answer.message}` };
}

/** The answer to a `data` argument. Needs the host's `files.artifacts`; an import also needs its conditional write. */
export async function executeData(raw: unknown, artifacts: FileOps | null): Promise<DataAnswer> {
  const request = dataRequest(raw);
  if (artifacts === null) throw new Error("This host does not provide files.artifacts, so data cannot read or describe files");
  if (request.kind === "import") return imported(artifacts, request.file);
  if (request.kind === "show") {
    const { ref, part, fieldOffset } = request;
    const window = { ...(part === undefined ? {} : { part }), ...(fieldOffset === undefined ? {} : { fieldOffset }) };
    return shown(artifacts, ref, window);
  }
  const page = await listDescriptions(artifacts, request.dir, request.cursor === undefined ? {} : { cursor: request.cursor });
  return { message: `Descriptions in ${cutText(request.dir)}: ${JSON.stringify(page)}`, instructions: LIST_INSTRUCTIONS };
}
