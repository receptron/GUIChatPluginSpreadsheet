// `confirm` (Revision 25, §5): records the user's answers about the existing reading, on the description the
// question was asked with and only while the dataset is fresh.

import type { CheckCells } from "./cellsCheck.js";
import { absentSetting } from "./acceptEdit.js";
import { applyConfirm, changeProblem, type ConfirmChange } from "./confirmEdit.js";
import { DataChangedError, DescriptionConflictError, InvalidDescriptionError } from "./errors.js";
import { readVerified } from "./readVerified.js";
import type { DataRef } from "./types.js";
import { replaceDescription, requireWriteIf, type DescriptionFiles } from "./writeIf.js";

/** Returns the new token. Throws `DescriptionConflictError` when the stored description is not the one `token` names,
 *  and `DataChangedError` when the dataset is not `fresh`, a description too large to verify included. The data check and the write are not one atomic step:
 *  data changed in between is reported stale by the next `readVerified`, so nothing is wrongly fresh. */
export async function confirm(
  files: DescriptionFiles,
  ref: DataRef,
  token: string,
  given: ConfirmChange,
  checkCells?: CheckCells,
): Promise<{ token: string; readingChanged: boolean }> {
  // A private copy before any await: the answer saved is the one submitted, whatever the caller does afterwards.
  const change = structuredClone(given);
  const problem = changeProblem(change);
  if (problem !== null) throw new TypeError(`Invalid answer: ${problem}`);
  const writeIf = requireWriteIf(files);
  const verified = await readVerified(files, ref, checkCells);
  if (verified.description === null && verified.result.state === "invalid") throw new InvalidDescriptionError(verified.ref, verified.problem ?? "unreadable");
  if (verified.description === null) throw new DataChangedError(verified.ref, verified.result);
  if (verified.token !== token) throw new DescriptionConflictError(verified.ref);
  if (verified.result.state !== "fresh") throw new DataChangedError(verified.ref, verified.result);
  // Only with a check: without one, confirm keeps writing what it always has.
  const absent = checkCells === undefined ? null : absentSetting(verified.description, change);
  if (absent !== null) throw new TypeError(`Invalid answer: ${absent}`);
  const result = applyConfirm(verified.description, change, () => crypto.randomUUID());
  if ("problem" in result) throw new TypeError(`Invalid answer: ${result.problem}`);
  const written = await replaceDescription(writeIf, verified.ref, result.edited, token);
  return { token: written.token, readingChanged: result.readingChanged };
}
