// One look at each file within one verification: a file named twice (a member shared with a direct input, a
// description two inputs point at) is read once, so every record of it is compared against the same bytes.

import type { FileOps } from "gui-chat-protocol";
import { sha256Hex } from "../contentVersion.js";
import { VERIFY_MAX_BYTES, type Snapshot } from "./types.js";

/** `oversized`: larger than `VERIFY_MAX_BYTES`, so not hashed. `unreadable`: not known to be absent, but a read failed. */
export type Observation = { kind: "absent" } | { kind: "oversized" } | { kind: "unreadable" } | { kind: "read"; bytes: Uint8Array; snapshot: Snapshot };
export type Observe = (key: string) => Promise<Observation>;

const OVERSIZED: Observation = { kind: "oversized" };
const UNREADABLE: Observation = { kind: "unreadable" };

async function existence(files: FileOps, key: string): Promise<boolean | null> {
  try {
    return await files.exists(key);
  } catch {
    return null;
  }
}

/** Reads and hashes a file at most `VERIFY_MAX_BYTES` long. The size is checked again on the bytes actually read,
 *  and those bytes are copied first, so the bytes returned are the bytes hashed whatever the host does with its buffer. */
async function readBounded(files: FileOps, key: string): Promise<Observation> {
  try {
    if ((await files.stat(key)).size > VERIFY_MAX_BYTES) return OVERSIZED;
    const hostBytes = await files.readBytes(key);
    if (hostBytes.length > VERIFY_MAX_BYTES) return OVERSIZED;
    const bytes = new Uint8Array(hostBytes);
    return { kind: "read", bytes, snapshot: { sha256: await sha256Hex(bytes), bytes: bytes.length } };
  } catch {
    return UNREADABLE;
  }
}

/** Only a file the host says does not exist is absent; any failure to read leaves it unverifiable. */
async function observeFile(files: FileOps, key: string): Promise<Observation> {
  const exists = await existence(files, key);
  if (exists === false) return { kind: "absent" };
  return exists === null ? UNREADABLE : readBounded(files, key);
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
