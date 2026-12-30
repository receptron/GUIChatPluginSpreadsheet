// Each deflated part of a zip package unpacked before SheetJS reads it, its output read until it passes the size the
// package's directory declares (by at most one chunk); stored parts are not unpacked. SheetJS sizes what it unpacks from the part's local header, where LibreOffice and Google Sheets write 0
// (the size follows the data), and then grows its buffer for as long as the stream runs; only unpacking the stream
// shows how far that is.

import { cutText } from "./cutText";
import { zipDirectory, zipEndRecordAt, type ZipDirectoryEntry } from "./zipSize";

const LOCAL_SIGNATURE = 0x04034b50;
const LOCAL_HEADER_BYTES = 30;
// Offsets within a local header (APPNOTE.TXT 4.3.7).
const LOCAL_METHOD = 8;
const LOCAL_UNPACKED_SIZE = 22;
const LOCAL_NAME_LENGTH = 26;
const LOCAL_EXTRA_LENGTH = 28;
const DEFLATED = 8;
// SheetJS takes a part's sizes from a zip64 record when one is present, whatever the headers say.
const ZIP64_EXTRA_ID = 0x0001;
const EXTRA_HEADER_BYTES = 4;
const EXTRA_SIZE = 2;

// SheetJS finds the end record by searching back from four bytes before the end of the file, and counts the parts
// from the record's this-disk field; the directory here is read from the last record that fits, by its total field.
const END_SIGNATURE = 0x06054b50;
const END_RECORD_BYTES = 22;
const SIGNATURE_BYTES = 4;
const END_DISK_ENTRIES = 8;
const END_TOTAL_ENTRIES = 10;
const DAMAGED = "its zip directory is missing or damaged";
const UNAVAILABLE = "this environment cannot unpack its parts to check them";

/** Where a deflated part's compressed bytes are, and the size its directory declares. */
interface DeflatedPart {
  name: string;
  start: number;
  end: number;
  unpackedBytes: number;
}

/** Does `extra` hold a zip64 record? Walked as SheetJS walks it. */
function hasZip64Record(extra: Uint8Array): boolean {
  const view = new DataView(extra.buffer, extra.byteOffset, extra.byteLength);
  let at = 0;
  while (at <= extra.byteLength - EXTRA_HEADER_BYTES) {
    if (view.getUint16(at, true) === ZIP64_EXTRA_ID) return true;
    at += EXTRA_HEADER_BYTES + view.getUint16(at + EXTRA_SIZE, true);
  }
  return false;
}

/** Why the local header of `entry` cannot be trusted to unpack within its directory's size, or null. */
function localHeaderProblem(view: DataView, entry: ZipDirectoryEntry, name: string): string | null {
  const at = entry.localOffset;
  if (at + LOCAL_HEADER_BYTES > view.byteLength || view.getUint32(at, true) !== LOCAL_SIGNATURE) return `part ${name} has no local header`;
  if (view.getUint16(at + LOCAL_METHOD, true) !== entry.method) return `part ${name} is compressed one way in its local header and another in the directory`;
  const localSize = view.getUint32(at + LOCAL_UNPACKED_SIZE, true);
  if (localSize !== 0 && localSize !== entry.unpackedBytes)
    return `part ${name} declares ${localSize} bytes in its local header and ${entry.unpackedBytes} in the directory`;
  const extraAt = at + LOCAL_HEADER_BYTES + view.getUint16(at + LOCAL_NAME_LENGTH, true);
  const localExtra = new Uint8Array(view.buffer, view.byteOffset, view.byteLength).subarray(extraAt, extraAt + view.getUint16(at + LOCAL_EXTRA_LENGTH, true));
  return hasZip64Record(entry.extra) || hasZip64Record(localExtra) ? `part ${name} carries a zip64 size record` : null;
}

/** The part `entry` names, a sentence when its headers are refused, or null when it is not deflated. */
function deflatedPart(bytes: Uint8Array, entry: ZipDirectoryEntry): DeflatedPart | string | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const name = cutText(entry.name);
  const problem = localHeaderProblem(view, entry, name);
  if (problem !== null) return problem;
  if (entry.method !== DEFLATED) return null;
  const local = entry.localOffset;
  const start = local + LOCAL_HEADER_BYTES + view.getUint16(local + LOCAL_NAME_LENGTH, true) + view.getUint16(local + LOCAL_EXTRA_LENGTH, true);
  if (start + entry.compressedBytes > bytes.byteLength) return `part ${name} runs past the end of the file`;
  return { name, start, end: start + entry.compressedBytes, unpackedBytes: entry.unpackedBytes };
}

/** How many bytes `reader` gives, stopping once past `cap`. */
async function bytesUpTo(reader: ReadableStreamDefaultReader<Uint8Array>, cap: number, total = 0): Promise<number> {
  const chunk = await reader.read();
  if (chunk.done) return total;
  const next = total + chunk.value.byteLength;
  if (next <= cap) return bytesUpTo(reader, cap, next);
  await reader.cancel();
  return next;
}

/** Why SheetJS would find another end record, or count the parts otherwise, than the directory read here; or null. */
function endRecordProblem(bytes: Uint8Array): string | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const end = zipEndRecordAt(bytes);
  if (end < 0) return DAMAGED;
  const tail = Array.from({ length: END_RECORD_BYTES - SIGNATURE_BYTES }, (_, back) => bytes.length - SIGNATURE_BYTES - back);
  if (tail.some((at) => at > end && view.getUint32(at, true) === END_SIGNATURE)) return "it has a second end-of-directory record in its last bytes";
  const sameCount = view.getUint16(end + END_DISK_ENTRIES, true) === view.getUint16(end + END_TOTAL_ENTRIES, true);
  return sameCount ? null : "its end-of-directory record counts its parts two ways";
}

/** `data` unpacked as a raw deflate stream, or null where the environment has no decompressor for that format. */
function inflatedStream(data: Uint8Array<ArrayBuffer>): ReadableStream<Uint8Array> | null {
  try {
    return new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  } catch {
    return null;
  }
}

/** Why `part` of `bytes` does not unpack to exactly the size its directory declares, or null when it does. */
async function inflatedProblem(bytes: Uint8Array, part: DeflatedPart): Promise<string | null> {
  const stream = inflatedStream(bytes.slice(part.start, part.end));
  if (stream === null) return UNAVAILABLE;
  try {
    const unpacked = await bytesUpTo(stream.getReader(), part.unpackedBytes);
    if (unpacked > part.unpackedBytes) return `part ${part.name} unpacks past the ${part.unpackedBytes} bytes its directory declares`;
    return unpacked < part.unpackedBytes ? `part ${part.name} unpacks to fewer bytes than its directory declares` : null;
  } catch {
    return `part ${part.name} is not one whole compressed stream`;
  }
}

/** Why opening the zip package `bytes` could unpack past what its directory declares, or null when every deflated part
 *  unpacks to exactly its declared size. Parts are checked one at a time, so at most one part's stream is open. */
export async function zipInflateProblem(bytes: Uint8Array): Promise<string | null> {
  const entries = zipDirectory(bytes);
  if (entries === null) return DAMAGED;
  const endProblem = endRecordProblem(bytes);
  if (endProblem !== null) return endProblem;
  const parts = entries.map((entry) => deflatedPart(bytes, entry));
  const refused = parts.find((part): part is string => typeof part === "string");
  if (refused !== undefined) return refused;
  const deflated = parts.filter((part): part is DeflatedPart => part !== null && typeof part !== "string");
  return deflated.reduce<Promise<string | null>>(async (previous, part) => (await previous) ?? inflatedProblem(bytes, part), Promise.resolve(null));
}
