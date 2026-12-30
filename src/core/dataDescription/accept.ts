// `accept` (Revision 25, §5 lines 68–83): the one writer that changes the snapshots, membership, `format` or what a
// part refers to. The rebuilt reading is accepted only against the description it was decided on and the files as
// they were when it was derived, the ones it drops included.

import type { DataRef, FileOps } from "gui-chat-protocol";
import { applyAccept, derivedProblem, discardedProblem, sameFiles, type DerivedFrom, type Rebuilt } from "./acceptEdit.js";
import { cellsVerdict, type CheckCells } from "./cellsCheck.js";
import { isJsonValue, sameValue } from "./checks.js";
import { changeProblem, type ConfirmChange } from "./confirmEdit.js";
import { setsValues } from "./keepConfirmed.js";
import { AcceptRefusedError, DataChangedError, DescriptionConflictError, FilesChangedError, FilesUnavailableError, InvalidDescriptionError } from "./errors.js";
import { observer, sameSnapshot, type Observation } from "./observe.js";
import { memberKey, workspacePath } from "./paths.js";
import { readFiles, type FilesRead } from "./readFiles.js";
import { readVerified, type VerifiedData } from "./readVerified.js";
import { TABLE1_ID } from "./table1.js";
import type { DataDescription, Snapshot } from "./types.js";
import { replaceDescription, requireWriteIf } from "./writeIf.js";

export interface AcceptOptions {
  /** A user's structural answer (§5 line 72), naming the settings and field properties answered, which are recorded as
   *  confirmed. The dataset must be fresh, and `derivedFrom` the files it already lists. */
  answer?: ConfirmChange;
  /** The user chose to make this ordinary data: its `inputs` are removed (§5 line 74). */
  detachInputs?: boolean;
  /** The user chose to drop content this writer does not know that the rebuilt reading would lose (§5 line 85). The
   *  rebuilt reading is the operation the user was shown: the caller keeps it with the question and passes it unchanged. */
  dropUnknown?: boolean;
  /** Per kept part, the settings and field properties the caller established are re-derived unchanged from the same cells
   *  (§5 line 71): they stay confirmed. Only names, like `answer`; a claim the two readings disprove is refused. */
  keepConfirmed?: ConfirmChange;
}

/** Why `names` cannot be given to `accept`, or null: it only names properties, and the values are in `rebuilt`. */
function namesProblem(names: ConfirmChange | undefined, what: string, named: string, label = ""): string | null {
  if (names === undefined) return null;
  const problem = changeProblem(names);
  if (problem !== null) return `${label}${problem}`;
  return names.parts.some(setsValues) ? `${what} to accept only names ${named}; the new values are in the rebuilt reading` : null;
}

/** Recovery stops when a file or input could not be verified, or the primary is gone (§5 line 79). */
const mustStop = (verified: VerifiedData): boolean =>
  verified.result.primaryMissing || verified.result.unverifiedLocal.length > 0 || verified.result.unverifiedInputs.length > 0;

/** The stored description, if it is usable, still the one `token` names, and in a state `accept` may act on. */
function decidedOn(verified: VerifiedData, token: string, options: AcceptOptions): DataDescription {
  if (verified.description === null && verified.result.state === "invalid") throw new InvalidDescriptionError(verified.ref, verified.problem ?? "unreadable");
  if (verified.description === null) throw new DataChangedError(verified.ref, verified.result);
  if (verified.token !== token) throw new DescriptionConflictError(verified.ref);
  if (mustStop(verified) || (options.answer !== undefined && verified.result.state !== "fresh")) throw new DataChangedError(verified.ref, verified.result);
  return verified.description;
}

/** The paths whose bytes are not the ones `derivedFrom` records. */
function changedPaths(read: FilesRead, derivedFrom: DerivedFrom): string[] {
  const primary = sameSnapshot(read.primary.snapshot, derivedFrom.describes) ? [] : [read.primary.path];
  const members = derivedFrom.members.filter((member) => {
    const file = read.members.get(member.name);
    return file === undefined || !sameSnapshot(file.snapshot, member.describes);
  });
  return [...primary, ...members.map((member) => read.members.get(member.name)?.path ?? member.name)];
}

/** A discarded member as observed now: its snapshot, `null` when absent, or `undefined` when it could not be read. */
const observedState = (observation: Observation): Snapshot | null | undefined =>
  observation.kind === "read" ? observation.snapshot : observation.kind === "absent" ? null : undefined;

const sameState = (a: Snapshot | null, b: Snapshot | null): boolean => (a === null || b === null ? a === b : sameSnapshot(a, b));

/** Throws unless each discarded member is still as the user was shown it: absent, or with the same bytes. */
async function requireDiscardedAsShown(files: FileOps, ref: DataRef, derivedFrom: DerivedFrom): Promise<void> {
  const observe = observer(files);
  const states = await Promise.all(derivedFrom.discarded.map(async (member) => observedState(await observe(memberKey(ref.path, member.name)))));
  const path = (name: string): string => workspacePath(memberKey(ref.path, name));
  const unread = derivedFrom.discarded.filter((_member, index) => states[index] === undefined).map((member) => path(member.name));
  if (unread.length > 0) throw new FilesUnavailableError(ref, unread);
  const changed = derivedFrom.discarded.filter((member, index) => !sameState(states[index] ?? null, member.describes)).map((member) => path(member.name));
  if (changed.length > 0) throw new FilesChangedError(ref, changed);
}

/** Rereads every file the operation relies on or discards; throws unless each is as `derivedFrom` records it. */
async function requireFilesAsDerived(files: FileOps, ref: DataRef, rebuilt: Rebuilt, derivedFrom: DerivedFrom): Promise<FilesRead> {
  const read = await readFiles(
    files,
    ref,
    (rebuilt.members ?? []).map((member) => member.name),
  );
  const changed = changedPaths(read, derivedFrom);
  if (changed.length > 0) throw new FilesChangedError(ref, changed);
  await requireDiscardedAsShown(files, ref, derivedFrom);
  return read;
}

// Not the refusal used without a check, which names why none could run: one did run here, on a CSV reading too.
const CELLS_NOT_TOLD = `its ${TABLE1_ID} reading could not be checked against the file's bytes`;

/** §7: accept refuses a reading whose cells are absent from the bytes it verified, and one its check cannot tell. */
async function requireCellsPresent(ref: DataRef, accepted: DataDescription, primary: Uint8Array, checkCells: CheckCells): Promise<void> {
  const cells = await cellsVerdict(checkCells, accepted, primary);
  if (cells.kind === "absent") throw new AcceptRefusedError(ref, `its ${TABLE1_ID} reading ${cells.problem}`);
  if (cells.kind === "unknown") throw new AcceptRefusedError(ref, CELLS_NOT_TOLD);
}

/** Throws `TypeError` unless the arguments describe one operation `accept` can check. */
function requireWellFormed(stored: DataDescription, rebuilt: Rebuilt, derivedFrom: DerivedFrom, options: AcceptOptions): void {
  const problem = discardedProblem(stored, rebuilt, derivedFrom);
  if (problem !== null) throw new TypeError(`Invalid rebuilt reading: ${problem}`);
  if (options.answer !== undefined && !sameFiles(stored, derivedFrom))
    throw new TypeError("An answer must be derived from the files the description already lists");
}

function acceptedOf(
  verified: VerifiedData,
  stored: DataDescription,
  rebuilt: Rebuilt,
  derivedFrom: DerivedFrom,
  options: AcceptOptions,
  cellsChecked: boolean,
): DataDescription {
  const context = {
    inputsChanged: verified.result.changedInputs.length > 0,
    detachInputs: options.detachInputs === true,
    dropUnknown: options.dropUnknown === true,
    answer: options.answer,
    keepConfirmed: options.keepConfirmed,
    cellsChecked,
  };
  const result = applyAccept(stored, rebuilt, derivedFrom, context, () => crypto.randomUUID());
  if ("refused" in result) throw new AcceptRefusedError(verified.ref, result.refused);
  if ("problem" in result) throw new TypeError(`Invalid rebuilt reading: ${result.problem}`);
  return result.accepted;
}

/** Throws `TypeError` unless the arguments give one snapshot per rebuilt member and the answer only names. */
function requireArguments(rebuilt: Rebuilt, derivedFrom: DerivedFrom, options: AcceptOptions): void {
  const problem =
    derivedProblem(rebuilt, derivedFrom) ??
    namesProblem(options.answer, "an answer", "what was answered") ??
    namesProblem(options.keepConfirmed, "keepConfirmed", "what stays confirmed", "keepConfirmed: ");
  if (problem !== null) throw new TypeError(`Invalid rebuilt reading: ${problem}`);
}

const copiedAs = <T>(copy: unknown, given: T): copy is T => sameValue(copy, given);

/** The private copy, made before any await, as the JSON that is checked and written: read once, through JSON itself, so no
 *  getter, prototype or hidden property can make what is checked differ from what is written. Throws `TypeError` unless
 *  `given` is plain JSON and its copy compares equal to it. */
function jsonCopy<T>(given: T): T {
  const copy: unknown = isJsonValue(given) ? JSON.parse(JSON.stringify(given)) : undefined;
  if (!copiedAs(copy, given)) throw new TypeError("Invalid rebuilt reading: the arguments must be plain JSON values");
  return copy;
}

/** Returns the new token. Throws `DescriptionConflictError`, `DataChangedError`, `FilesChangedError`,
 *  `FilesUnavailableError`, `AcceptRefusedError` or `InvalidDescriptionError`, writing nothing. */
export async function accept(
  files: FileOps,
  ref: DataRef,
  token: string,
  givenRebuilt: Rebuilt,
  givenDerivedFrom: DerivedFrom,
  givenOptions: AcceptOptions = {},
  checkCells?: CheckCells,
): Promise<{ token: string }> {
  const [rebuilt, derivedFrom, options] = [jsonCopy(givenRebuilt), jsonCopy(givenDerivedFrom), jsonCopy(givenOptions)] as const;
  requireArguments(rebuilt, derivedFrom, options);
  const writeIf = requireWriteIf(files);
  const verified = await readVerified(files, ref, checkCells);
  const stored = decidedOn(verified, token, options);
  requireWellFormed(stored, rebuilt, derivedFrom, options);
  const read = await requireFilesAsDerived(files, verified.ref, rebuilt, derivedFrom);
  const accepted = acceptedOf(verified, stored, rebuilt, derivedFrom, options, checkCells !== undefined);
  if (checkCells !== undefined) await requireCellsPresent(verified.ref, accepted, read.primary.bytes, checkCells);
  return replaceDescription(writeIf, verified.ref, accepted, token);
}
