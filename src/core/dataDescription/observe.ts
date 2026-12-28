// One look at each file within one verification: a file named twice (a member shared with a direct input, a
// description two inputs point at) is read once, so every record of it is compared against the same bytes.

import type { FileOps } from "gui-chat-protocol";
import { sha256Hex } from "../contentVersion.js";
import { VERIFY_MAX_BYTES, type Snapshot } from "./types.js";

/** `unverifiable`: present, or not known to be absent, but not read and hashed (too large, or a read failed). */
export type Observation = { kind: "absent" } | { kind: "unverifiable" } | { kind: "read"; bytes: Uint8Array; snapshot: Snapshot };
export type Observe = (key: string) => Promise<Observation>;

const UNVERIFIABLE: Observation = { kind: "unverifiable" };

async function existence(files: FileOps, key: string): Promise<boolean | null> {
  try {
    return await files.exists(key);
  } catch {
    return null;
  }
}

/** Reads and hashes a file at most `VERIFY_MAX_BYTES` long; the size is checked again on the bytes actually read. */
async function readBounded(files: FileOps, key: string): Promise<Observation> {
  try {
    if ((await files.stat(key)).size > VERIFY_MAX_BYTES) return UNVERIFIABLE;
    const bytes = await files.readBytes(key);
    if (bytes.length > VERIFY_MAX_BYTES) return UNVERIFIABLE;
    return { kind: "read", bytes, snapshot: { sha256: await sha256Hex(bytes), bytes: bytes.length } };
  } catch {
    return UNVERIFIABLE;
  }
}

/** Only a file the host says does not exist is absent; any failure to read leaves it unverifiable. */
async function observeFile(files: FileOps, key: string): Promise<Observation> {
  const exists = await existence(files, key);
  if (exists === false) return { kind: "absent" };
  return exists === null ? UNVERIFIABLE : readBounded(files, key);
}

/** An observer for one verification call: the first look at a key is the only one. */
export function observer(files: FileOps): Observe {
  const seen = new Map<string, Promise<Observation>>();
  return (key) => {
    const known = seen.get(key);
    if (known !== undefined) return known;
    const first = observeFile(files, key);
    seen.set(key, first);
    return first;
  };
}

export const sameSnapshot = (a: Snapshot, b: Snapshot): boolean => a.sha256 === b.sha256 && a.bytes === b.bytes;
