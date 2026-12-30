// The conditional write a host must offer before descriptions can be written (Revision 25, §5).

import { isWriteConflictError, type DataRef, type FileOps } from "gui-chat-protocol";
import { DescriptionConflictError, DescriptionsReadOnlyError } from "./errors.js";
import { surelyFreeOfNegativeZero } from "./negativeZero.js";
import { descriptionKey } from "./paths.js";
import { VERIFY_MAX_BYTES, type DataDescription } from "./types.js";

/** The host's `FileOps.writeIf` once it is known to exist. §2: canonical paths stay paired with their descriptions
 *  under NFKC, case mapping and dropped trailing dots or white space; a host normalising beyond that must reject an
 *  alias crossing into a `.gcmeta.json` name. */
export type WriteIf = NonNullable<FileOps["writeIf"]>;

export function requireWriteIf(files: FileOps): WriteIf {
  const { writeIf } = files;
  if (writeIf === undefined) throw new DescriptionsReadOnlyError();
  return writeIf.bind(files);
}

/** `JSON.stringify` writes -0 as 0; a placeholder no stored string contains carries the sign through. */
function stringifyWithSignedZero(value: unknown, plain: string): string {
  const marker = `-0:${crypto.randomUUID()}`;
  if (plain.includes(marker)) throw new Error("signed-zero marker collision");
  const marked = JSON.stringify(value, (_key, item: unknown) => (Object.is(item, -0) ? marker : item));
  return marked === plain ? plain : marked.replaceAll(`"${marker}"`, "-0");
}

/** Whether `value` is surely free of -0, false too when finding out fails (a walk past a `Set`'s capacity). */
function surelyFree(value: unknown): boolean {
  try {
    return surelyFreeOfNegativeZero(value);
  } catch {
    return false;
  }
}

/** A replacer recurses in script and overflows at a depth a plain stringify still writes; the plain output is used
 *  then, but only when there is surely no -0 to lose. Every value the replacer can take is written as it was. */
function stringifyKeepingSignedZero(value: unknown): string {
  const plain = JSON.stringify(value);
  try {
    return stringifyWithSignedZero(value, plain);
  } catch (error) {
    if (error instanceof RangeError && surelyFree(value)) return plain;
    throw error;
  }
}

/** Compact JSON, refused when it would be too large to verify: a write must never turn a readable description unreadable. */
export function serializeDescription(description: DataDescription): string {
  const content = stringifyKeepingSignedZero(description);
  if (new TextEncoder().encode(content).length > VERIFY_MAX_BYTES) throw new RangeError(`The description would exceed ${VERIFY_MAX_BYTES} bytes`);
  return content;
}

/** Writes the description at `ref` only if its stored bytes are still the ones `token` names; returns the new token. */
export async function replaceDescription(writeIf: WriteIf, ref: DataRef, description: DataDescription, token: string): Promise<{ token: string }> {
  try {
    return { token: (await writeIf(descriptionKey(ref.path), serializeDescription(description), { sha256: token })).sha256 };
  } catch (error) {
    if (isWriteConflictError(error)) throw new DescriptionConflictError(ref);
    throw error;
  }
}
