// `importData` (Revision 25, §3): a new dataset from real bytes and an initial description, never colliding with
// an existing file and never adopting a description left behind by a deleted one.

import { isWriteConflictError, type DataRef, type FileOps } from "gui-chat-protocol";
import { sha256Hex } from "../contentVersion.js";
import { cellsVerdict, type CheckCells } from "./cellsCheck.js";
import { candidateNames, isNameTooLongToStore, MAX_STORED_NAME_BYTES } from "./importNames.js";
import { IncompleteImportError } from "./errors.js";
import { descriptionProblem, isDataDescription } from "./guards.js";
import { artifactKey, descriptionKey, isCanonicalRelPath } from "./paths.js";
import { DESCRIPTION_SCHEMA, DESCRIPTION_SUFFIX, type DataDescription } from "./types.js";
import { requireWriteIf, serializeDescription, type WriteIf } from "./writeIf.js";

/** What the caller decides; `importData` adds what only the bytes and a new identity give. */
export type ImportDraft = Omit<DataDescription, "schema" | "id" | "describes" | "interpretation">;

const ARTIFACTS_DIR = "artifacts";

const isImportDir = (dir: string): boolean => dir === ARTIFACTS_DIR || (dir.startsWith(`${ARTIFACTS_DIR}/`) && isCanonicalRelPath(dir));

async function newDescription(bytes: Uint8Array, draft: ImportDraft): Promise<DataDescription> {
  if (draft.members !== undefined && draft.members.length > 0) throw new TypeError("importData imports one file: a draft cannot list members");
  const describes = { sha256: await sha256Hex(bytes), bytes: bytes.length };
  const description: unknown = { ...draft, schema: DESCRIPTION_SCHEMA, id: crypto.randomUUID(), describes, interpretation: crypto.randomUUID() };
  if (!isDataDescription(description)) throw new TypeError(`Invalid import draft: ${descriptionProblem(description) ?? "not a description"}`);
  return description;
}

/** Creates `path` if it is still free: false when another writer got there first. */
async function createPrimary(writeIf: WriteIf, path: string, bytes: Uint8Array): Promise<boolean> {
  try {
    // A fresh copy per attempt: a host may consume or clear the buffer it was given, even on a lost race.
    await writeIf(artifactKey(path), new Uint8Array(bytes), "absent");
    return true;
  } catch (error) {
    if (isWriteConflictError(error)) return false;
    throw error;
  }
}

/** The description as it will be stored, serialised as soon as it is validated. */
interface Serialized {
  id: string;
  content: string;
}

async function createDescription(writeIf: WriteIf, path: string, description: Serialized): Promise<string> {
  try {
    return (await writeIf(descriptionKey(path), description.content, "absent")).sha256;
  } catch (error) {
    throw new IncompleteImportError(path, { cause: error });
  }
}

async function bothFree(files: FileOps, path: string): Promise<boolean> {
  const [primary, description] = await Promise.all([files.exists(artifactKey(path)), files.exists(descriptionKey(path))]);
  return !primary && !description;
}

/** The first free name, tried in order from `index`: a name is free only when its primary and its description both are. */
async function importAs(
  files: FileOps,
  writeIf: WriteIf,
  paths: string[],
  index: number,
  bytes: Uint8Array,
  description: Serialized,
): Promise<{ ref: DataRef; token: string }> {
  const path = paths[index];
  if (path === undefined) throw new Error("importData found no free name");
  if (!(await bothFree(files, path)) || !(await createPrimary(writeIf, path, bytes))) return importAs(files, writeIf, paths, index + 1, bytes, description);
  const token = await createDescription(writeIf, path, description);
  return { ref: { id: description.id, path }, token };
}

/** §7: an import is refused when its reading names cells the bytes lack. A check that cannot tell lets it through:
 *  `readVerified` given the same check then reports the reading unverified; without one, it reports what it always has. */
async function requireCellsNotAbsent(description: DataDescription, bytes: Uint8Array, checkCells: CheckCells | undefined): Promise<void> {
  const cells = await cellsVerdict(checkCells, description, bytes);
  if (cells.kind === "absent") throw new TypeError(`Invalid import draft: its reading ${cells.problem}`);
}

/** Refuses a folder outside artifacts/ and a name that is not one segment or too long to keep beside its description. */
function requireImportPlace(dir: string, name: string): void {
  if (!isImportDir(dir)) throw new TypeError(`Not a folder under ${ARTIFACTS_DIR}/: ${dir}`);
  if (!isCanonicalRelPath(name) || name.includes("/")) throw new TypeError(`Not a file name: ${name}`);
  if (isNameTooLongToStore(name))
    throw new RangeError(
      `File name too long to keep beside its description (over ${MAX_STORED_NAME_BYTES} UTF-8 bytes with ${DESCRIPTION_SUFFIX}): use a shorter name`,
    );
}

/** `dir` is a workspace folder (`artifacts/data`); `name` one path segment. The ref exists only once both files do.
 *  `checkCells`, from the plugin that knows the reading, refuses one naming cells the bytes lack. */
export async function importData(
  files: FileOps,
  dir: string,
  name: string,
  givenBytes: Uint8Array,
  givenDraft: ImportDraft,
  checkCells?: CheckCells,
): Promise<{ ref: DataRef; token: string }> {
  // Private copies before any await: what is hashed, validated and written is what was passed in.
  const bytes = new Uint8Array(givenBytes);
  const draft = structuredClone(givenDraft);
  requireImportPlace(dir, name);
  const writeIf = requireWriteIf(files);
  const description = await newDescription(bytes, draft);
  await requireCellsNotAbsent(description, bytes, checkCells);
  const paths = candidateNames(name).map((candidate) => `${dir}/${candidate}`);
  return importAs(files, writeIf, paths, 0, bytes, { id: description.id, content: serializeDescription(description) });
}
