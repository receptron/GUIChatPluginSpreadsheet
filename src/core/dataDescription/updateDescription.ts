// `updateDescription` (Revision 25, §5): edits what does not change how values are read, on the description the
// change was decided on and no other.

import { applyEdit, type DescriptionEdit } from "./descriptionEdit.js";
import { DescriptionConflictError, InvalidDescriptionError, WriteConflictError } from "./errors.js";
import { descriptionKey } from "./paths.js";
import { readDescription } from "./readVerified.js";
import type { DataRef } from "./types.js";
import { requireWriteIf, serializeDescription, type DescriptionFiles } from "./writeIf.js";

/** Returns the new token. Throws `DescriptionConflictError` when the stored description is not the one `token` names. */
export async function updateDescription(files: DescriptionFiles, ref: DataRef, token: string, given: DescriptionEdit): Promise<{ token: string }> {
  // A private copy before any await: the decision saved is the one submitted, whatever the caller does afterwards.
  const edit = structuredClone(given);
  const writeIf = requireWriteIf(files);
  const current = await readDescription(files, ref);
  if (current.description === null) throw new InvalidDescriptionError(current.ref, current.problem ?? "unreadable");
  if (current.token !== token) throw new DescriptionConflictError(current.ref);
  const result = applyEdit(current.description, edit);
  if ("problem" in result) throw new TypeError(`Invalid edit: ${result.problem}`);
  try {
    return { token: (await writeIf(descriptionKey(current.ref.path), serializeDescription(result.edited), { sha256: token })).sha256 };
  } catch (error) {
    if (error instanceof WriteConflictError) throw new DescriptionConflictError(current.ref);
    throw error;
  }
}
