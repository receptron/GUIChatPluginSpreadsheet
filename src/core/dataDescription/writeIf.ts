// The conditional write a host must offer before descriptions can be written (Revision 25, §5).

import type { FileOps } from "gui-chat-protocol";
import { DescriptionsReadOnlyError } from "./errors.js";
import { VERIFY_MAX_BYTES, type DataDescription } from "./types.js";

export type WriteExpectation = { sha256: string } | "absent";
export type WriteIf = (rel: string, content: string | Uint8Array, expect: WriteExpectation) => Promise<{ sha256: string }>;

/** `FileOps` with the optional `writeIf` the protocol is to gain. The host makes it atomic and throws `WriteConflictError`.
 *  §2: keys the host normalises to one file are one key, or rejected; that includes any alias of a `.gcmeta.json` name
 *  (trailing dots, Unicode normalisation), which the helpers cannot see. They only reserve the suffix in either case. */
export type DescriptionFiles = FileOps & { writeIf?: WriteIf };

export function requireWriteIf(files: DescriptionFiles): WriteIf {
  const { writeIf } = files;
  if (writeIf === undefined) throw new DescriptionsReadOnlyError();
  return writeIf.bind(files);
}

/** Compact JSON, refused when it would be too large to verify: a write must never turn a readable description unreadable. */
export function serializeDescription(description: DataDescription): string {
  const content = JSON.stringify(description);
  if (new TextEncoder().encode(content).length > VERIFY_MAX_BYTES) throw new RangeError(`The description would exceed ${VERIFY_MAX_BYTES} bytes`);
  return content;
}
