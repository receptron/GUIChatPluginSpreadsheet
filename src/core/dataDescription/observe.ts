// One look at each file within one verification: a file named twice (a member shared with a direct input) is
// read once, so every recorded snapshot of it is compared against the same bytes.

import type { FileOps } from "gui-chat-protocol";
import { sha256Hex } from "../contentVersion.js";
import { VERIFY_MAX_BYTES, type Snapshot } from "./types.js";

export type Observation = { kind: "absent" } | { kind: "oversized" } | { kind: "read"; bytes: Uint8Array; snapshot: Snapshot };
export type Observe = (key: string) => Promise<Observation>;

/** A file that cannot be read is treated as absent: it is never taken as matching anything. */
async function observeFile(files: FileOps, key: string): Promise<Observation> {
  try {
    if (!(await files.exists(key))) return { kind: "absent" };
    if ((await files.stat(key)).size > VERIFY_MAX_BYTES) return { kind: "oversized" };
    const bytes = await files.readBytes(key);
    return { kind: "read", bytes, snapshot: { sha256: await sha256Hex(bytes), bytes: bytes.length } };
  } catch {
    return { kind: "absent" };
  }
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
