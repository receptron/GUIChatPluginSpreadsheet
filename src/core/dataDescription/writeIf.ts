// The conditional write a host must offer before descriptions can be written (Revision 25, §5).

import type { FileOps } from "gui-chat-protocol";
import { DescriptionsReadOnlyError } from "./errors.js";
import type { DataDescription } from "./types.js";

export type WriteExpectation = { sha256: string } | "absent";
export type WriteIf = (rel: string, content: string | Uint8Array, expect: WriteExpectation) => Promise<{ sha256: string }>;

/** `FileOps` with the optional `writeIf` the protocol is to gain. The host makes it atomic and throws `WriteConflictError`. */
export type DescriptionFiles = FileOps & { writeIf?: WriteIf };

export function requireWriteIf(files: DescriptionFiles): WriteIf {
  const { writeIf } = files;
  if (writeIf === undefined) throw new DescriptionsReadOnlyError();
  return writeIf.bind(files);
}

// Compact: formatting would make every edit grow the file, and push a description near the size limit over it.
export const serializeDescription = (description: DataDescription): string => JSON.stringify(description);
