// The conditional write a host must offer before descriptions can be written (Revision 25, §5).

import type { FileOps } from "gui-chat-protocol";
import { DescriptionConflictError, DescriptionsReadOnlyError, WriteConflictError } from "./errors.js";
import { descriptionKey } from "./paths.js";
import { VERIFY_MAX_BYTES, type DataDescription, type DataRef } from "./types.js";

export type WriteExpectation = { sha256: string } | "absent";
export type WriteIf = (rel: string, content: string | Uint8Array, expect: WriteExpectation) => Promise<{ sha256: string }>;

/** `FileOps` with the optional `writeIf` the protocol is to gain. The host makes it atomic and throws `WriteConflictError`.
 *  §2: keys the host normalises to one file are one key, or rejected. Canonical paths stay paired with their
 *  descriptions under NFKC, case mapping and dropped trailing dots or white space; a host normalising beyond that must
 *  reject an alias crossing into a `.gcmeta.json` name. */
export type DescriptionFiles = FileOps & { writeIf?: WriteIf };

export function requireWriteIf(files: DescriptionFiles): WriteIf {
  const { writeIf } = files;
  if (writeIf === undefined) throw new DescriptionsReadOnlyError();
  return writeIf.bind(files);
}

/** `JSON.stringify` writes -0 as 0; a placeholder no stored string contains carries the sign through. */
function stringifyKeepingSignedZero(value: unknown): string {
  const plain = JSON.stringify(value);
  const marker = `-0:${crypto.randomUUID()}`;
  if (plain.includes(marker)) throw new Error("signed-zero marker collision");
  const marked = JSON.stringify(value, (_key, item: unknown) => (Object.is(item, -0) ? marker : item));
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
    if (error instanceof WriteConflictError) throw new DescriptionConflictError(ref);
    throw error;
  }
}
