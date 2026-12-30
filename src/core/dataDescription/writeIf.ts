// The conditional write a host must offer before descriptions can be written (Revision 25, §5).

import { isWriteConflictError, type DataRef, type FileOps } from "gui-chat-protocol";
import { DescriptionConflictError, DescriptionsReadOnlyError } from "./errors.js";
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

/** `JSON.stringify` writes NaN and ±Infinity (boxed too) as null; a write must not change a value the edit did not touch. */
function refuseNonFinite(key: string, item: unknown): void {
  const number = item instanceof Number ? item.valueOf() : item;
  if (typeof number === "number" && !Number.isFinite(number))
    throw new RangeError(`The description holds ${number} at "${key}", which JSON would write as null`);
}

/** `JSON.stringify` writes -0 as 0; a placeholder no stored string contains carries the sign through. */
function stringifyKeepingSignedZero(value: unknown): string {
  const plain = JSON.stringify(value);
  const marker = `-0:${crypto.randomUUID()}`;
  if (plain.includes(marker)) throw new Error("signed-zero marker collision");
  const marked = JSON.stringify(value, (key, item: unknown) => {
    refuseNonFinite(key, item);
    return Object.is(item, -0) ? marker : item;
  });
  return marked === plain ? plain : marked.replaceAll(`"${marker}"`, "-0");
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
