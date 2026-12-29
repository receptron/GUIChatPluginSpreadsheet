// `readFiles` (Revision 25, §5): the bytes a rebuilt reading is derived from, each file read once, with the
// snapshots `accept` then checks the files against.

import type { FileOps, DataRef } from "gui-chat-protocol";
import { FilesUnavailableError, InvalidDescriptionError } from "./errors.js";
import { isDataRef } from "./guards.js";
import { readDescription } from "./readVerified.js";
import { observer, type Observe } from "./observe.js";
import { artifactKey, isCanonicalRelPath, isReservedName, memberKey, workspacePath } from "./paths.js";
import type { Snapshot } from "./types.js";

export interface FileRead {
  /** Workspace path, e.g. `artifacts/data/sales.csv`. */
  path: string;
  bytes: Uint8Array;
  snapshot: Snapshot;
}

export interface FilesRead {
  primary: FileRead;
  /** By member name, in the order asked. */
  members: Map<string, FileRead>;
}

/** Why a member name cannot be read as one, or null. */
function memberNameProblem(ref: DataRef, names: string[]): string | null {
  const bad = names.findIndex((name) => !isCanonicalRelPath(name) || isReservedName(name) || memberKey(ref.path, name) === artifactKey(ref.path));
  if (bad >= 0) return `${JSON.stringify(names[bad]) ?? String(names[bad])} is not a member name`;
  const twice = names.find((name, index) => names.indexOf(name) !== index);
  return twice === undefined ? null : `${twice} is named twice`;
}

function ownArguments(given: DataRef, givenNames: string[]): { ref: DataRef; names: string[] } {
  const ref = { id: given.id, path: given.path };
  const names = [...givenNames];
  if (!isDataRef(ref)) throw new TypeError(`Not a data reference: ${JSON.stringify(given)}`);
  const problem = memberNameProblem(ref, names);
  if (problem !== null) throw new TypeError(problem);
  return { ref, names };
}

async function readOne(observe: Observe, key: string): Promise<{ path: string; read: FileRead | null }> {
  const path = workspacePath(key);
  const observation = await observe(key);
  return { path, read: observation.kind === "read" ? { path, bytes: observation.bytes, snapshot: observation.snapshot } : null };
}

/** Reads the primary of `ref` and each named member. Throws `DataMovedError` when no description with `ref.id` is at
 *  `ref.path`, `InvalidDescriptionError` when the one there cannot be used, and `FilesUnavailableError` naming every file it could not read. */
export async function readFiles(files: FileOps, given: DataRef, givenNames: string[]): Promise<FilesRead> {
  const { ref, names } = ownArguments(given, givenNames);
  // §5 line 66: every read checks identity, so a reading is never derived from another dataset's files.
  const loaded = await readDescription(files, ref);
  if (loaded.description === null) throw new InvalidDescriptionError(ref, loaded.problem ?? "unreadable");
  const observe = observer(files);
  const [primary, ...members] = await Promise.all(
    [artifactKey(ref.path), ...names.map((name) => memberKey(ref.path, name))].map((key) => readOne(observe, key)),
  );
  const unread = [primary, ...members].filter((file) => file?.read === null).map((file) => file?.path ?? "");
  if (primary?.read == null || unread.length > 0) throw new FilesUnavailableError(ref, unread);
  const read = members.map((member) => member.read).filter((member): member is FileRead => member !== null);
  return { primary: primary.read, members: new Map(read.map((member, index) => [names[index] ?? "", member])) };
}
