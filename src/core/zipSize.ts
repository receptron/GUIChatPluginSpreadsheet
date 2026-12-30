// A zip package's central directory read without unpacking anything: each part's sizes and where its local header
// is, so a small file that would unpack to a huge one can be refused first. Pure.

const END_SIGNATURE = 0x06054b50;
const ENTRY_SIGNATURE = 0x02014b50;
const END_RECORD_BYTES = 22;
const MAX_COMMENT_BYTES = 0xffff;
const ENTRY_HEADER_BYTES = 46;
// Offsets within the end record and within a directory entry (APPNOTE.TXT 4.3.12 and 4.3.16).
const END_ENTRY_COUNT = 10;
const END_DIRECTORY_OFFSET = 16;
const ENTRY_METHOD = 10;
const ENTRY_COMPRESSED_SIZE = 20;
const ENTRY_UNPACKED_SIZE = 24;
const ENTRY_NAME_LENGTH = 28;
const ENTRY_EXTRA_LENGTH = 30;
const ENTRY_COMMENT_LENGTH = 32;
const ENTRY_LOCAL_OFFSET = 42;
// A size of all ones means the real size is in a zip64 record, which a workbook within the limits never needs.
const ZIP64_MARK = 0xffffffff;

/** One part as the package's directory declares it. */
export interface ZipDirectoryEntry {
  name: string;
  method: number;
  compressedBytes: number;
  unpackedBytes: number;
  localOffset: number;
  extra: Uint8Array;
}

/** Where the end-of-directory record starts, searching back over the longest comment allowed; -1 when there is none. */
function endRecordAt(view: DataView): number {
  const last = view.byteLength - END_RECORD_BYTES;
  const first = Math.max(0, last - MAX_COMMENT_BYTES);
  const offsets = Array.from({ length: Math.max(0, last - first + 1) }, (_, back) => last - back);
  return offsets.find((offset) => view.getUint32(offset, true) === END_SIGNATURE) ?? -1;
}

/** The directory entry at `offset`, or null when it is cut short, malformed or zip64. */
function entryAt(view: DataView, offset: number): ZipDirectoryEntry | null {
  if (offset + ENTRY_HEADER_BYTES > view.byteLength || view.getUint32(offset, true) !== ENTRY_SIGNATURE) return null;
  const unpackedBytes = view.getUint32(offset + ENTRY_UNPACKED_SIZE, true);
  if (unpackedBytes === ZIP64_MARK) return null;
  const nameAt = offset + ENTRY_HEADER_BYTES;
  const extraAt = nameAt + view.getUint16(offset + ENTRY_NAME_LENGTH, true);
  const bytes = new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
  return {
    name: new TextDecoder().decode(bytes.subarray(nameAt, extraAt)),
    method: view.getUint16(offset + ENTRY_METHOD, true),
    compressedBytes: view.getUint32(offset + ENTRY_COMPRESSED_SIZE, true),
    unpackedBytes,
    localOffset: view.getUint32(offset + ENTRY_LOCAL_OFFSET, true),
    extra: bytes.subarray(extraAt, extraAt + view.getUint16(offset + ENTRY_EXTRA_LENGTH, true)),
  };
}

/** The `count` entries from `start`, or null when one is cut short, malformed or zip64. */
function entriesFrom(view: DataView, start: number, count: number): ZipDirectoryEntry[] | null {
  const entries: ZipDirectoryEntry[] = [];
  let offset = start;
  while (entries.length < count) {
    const entry = entryAt(view, offset);
    if (entry === null) return null;
    entries.push(entry);
    const variable =
      view.getUint16(offset + ENTRY_NAME_LENGTH, true) +
      view.getUint16(offset + ENTRY_EXTRA_LENGTH, true) +
      view.getUint16(offset + ENTRY_COMMENT_LENGTH, true);
    offset += ENTRY_HEADER_BYTES + variable;
  }
  return entries;
}

/** Where the package's end-of-directory record starts, or -1 when it has none. */
export const zipEndRecordAt = (bytes: Uint8Array): number => endRecordAt(new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength));

/** The parts the package's directory declares, or null when it has no readable directory. */
export function zipDirectory(bytes: Uint8Array): ZipDirectoryEntry[] | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const end = endRecordAt(view);
  if (end < 0) return null;
  return entriesFrom(view, view.getUint32(end + END_DIRECTORY_OFFSET, true), view.getUint16(end + END_ENTRY_COUNT, true));
}

/** The total unpacked size the package's directory declares, or null when it has no readable directory. */
export function zipUnpackedBytes(bytes: Uint8Array): number | null {
  const entries = zipDirectory(bytes);
  return entries === null ? null : entries.reduce((total, entry) => total + entry.unpackedBytes, 0);
}
