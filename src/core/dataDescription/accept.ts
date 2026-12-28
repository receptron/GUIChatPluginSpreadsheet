// `accept` (Revision 25, §5 lines 71–74): the one writer that changes the snapshots, membership, `format` or what a
// part refers to. The rebuilt reading is accepted only against the files it was derived from and the description
// it was decided on.

import { applyAccept, derivedProblem, sameFiles, type DerivedFrom, type Rebuilt } from "./acceptEdit.js";
import { AcceptRefusedError, DataChangedError, DescriptionConflictError, FilesChangedError, InvalidDescriptionError } from "./errors.js";
import { sameSnapshot } from "./observe.js";
import { readFiles, type FilesRead } from "./readFiles.js";
import { readVerified, type VerifiedData } from "./readVerified.js";
import type { DataDescription, DataRef } from "./types.js";
import { replaceDescription, requireWriteIf, type DescriptionFiles } from "./writeIf.js";

export interface AcceptOptions {
  /** A user's structural answer (§5 line 72): the dataset must be fresh, and `derivedFrom` the files it already lists. */
  answer?: boolean;
  /** The user chose to make this ordinary data: its `inputs` are removed (§5 line 74). */
  detachInputs?: boolean;
}

/** The stored description, if it is usable and still the one `token` names. */
function decidedOn(verified: VerifiedData, token: string, options: AcceptOptions): DataDescription {
  if (verified.description === null && verified.result.state === "invalid") throw new InvalidDescriptionError(verified.ref, verified.problem ?? "unreadable");
  if (verified.description === null) throw new DataChangedError(verified.ref, verified.result);
  if (verified.token !== token) throw new DescriptionConflictError(verified.ref);
  if (options.answer === true && verified.result.state !== "fresh") throw new DataChangedError(verified.ref, verified.result);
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

/** Rereads the files the rebuilt reading lists; throws `FilesChangedError` unless they are the ones `derivedFrom` records. */
async function requireDerivedFiles(files: DescriptionFiles, ref: DataRef, rebuilt: Rebuilt, derivedFrom: DerivedFrom): Promise<void> {
  const read = await readFiles(
    files,
    ref,
    (rebuilt.members ?? []).map((member) => member.name),
  );
  const changed = changedPaths(read, derivedFrom);
  if (changed.length > 0) throw new FilesChangedError(ref, changed);
}

function acceptedOf(verified: VerifiedData, stored: DataDescription, rebuilt: Rebuilt, derivedFrom: DerivedFrom, options: AcceptOptions): DataDescription {
  const context = { fresh: verified.result.state === "fresh", detachInputs: options.detachInputs === true };
  const result = applyAccept(stored, rebuilt, derivedFrom, context, () => crypto.randomUUID());
  if ("refused" in result) throw new AcceptRefusedError(verified.ref, result.refused);
  if ("problem" in result) throw new TypeError(`Invalid rebuilt reading: ${result.problem}`);
  return result.accepted;
}

/** Returns the new token. Throws `DescriptionConflictError`, `DataChangedError`, `FilesChangedError`,
 *  `FilesUnavailableError`, `AcceptRefusedError` or `InvalidDescriptionError`, writing nothing. */
export async function accept(
  files: DescriptionFiles,
  ref: DataRef,
  token: string,
  givenRebuilt: Rebuilt,
  givenDerivedFrom: DerivedFrom,
  givenOptions: AcceptOptions = {},
): Promise<{ token: string }> {
  // Private copies before any await: what is checked and written is what was passed in.
  const [rebuilt, derivedFrom, options] = structuredClone([givenRebuilt, givenDerivedFrom, givenOptions] as const);
  const problem = derivedProblem(rebuilt, derivedFrom);
  if (problem !== null) throw new TypeError(`Invalid rebuilt reading: ${problem}`);
  const writeIf = requireWriteIf(files);
  const verified = await readVerified(files, ref);
  const stored = decidedOn(verified, token, options);
  if (options.answer === true && !sameFiles(stored, derivedFrom)) throw new TypeError("An answer must be derived from the files the description already lists");
  await requireDerivedFiles(files, verified.ref, rebuilt, derivedFrom);
  return replaceDescription(writeIf, verified.ref, acceptedOf(verified, stored, rebuilt, derivedFrom, options), token);
}
