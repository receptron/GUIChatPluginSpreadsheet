// How many bytes a zip package says it holds once unpacked, read from its central directory without
// unpacking anything, so a small file that would unpack to a huge one can be refused first. Pure.

const END_SIGNATURE = 0x06054b50;
const ENTRY_SIGNATURE = 0x02014b50;
const END_RECORD_BYTES = 22;
const MAX_COMMENT_BYTES = 0xffff;
const ENTRY_HEADER_BYTES = 46;
// Offsets within the end record and within a directory entry (APPNOTE.TXT 4.3.12 and 4.3.16).
const END_ENTRY_COUNT = 10;
const END_DIRECTORY_OFFSET = 16;
const ENTRY_UNPACKED_SIZE = 24;
const ENTRY_NAME_LENGTH = 28;
const ENTRY_EXTRA_LENGTH = 30;
const ENTRY_COMMENT_LENGTH = 32;
// A size of all ones means the real size is in a zip64 record, which a workbook within the limits never needs.
const ZIP64_MARK = 0xffffffff;

/** Where the end-of-directory record starts, searching back over the longest comment allowed; -1 when there is none. */
function endRecordAt(view: DataView): number {
  const last = view.byteLength - END_RECORD_BYTES;
  const first = Math.max(0, last - MAX_COMMENT_BYTES);
  const offsets = Array.from({ length: Math.max(0, last - first + 1) }, (_, back) => last - back);
  return offsets.find((offset) => view.getUint32(offset, true) === END_SIGNATURE) ?? -1;
}

/** The unpacked size of each entry from `start`, or null when an entry is cut short, malformed or zip64. */
function entrySizes(view: DataView, start: number, count: number): number[] | null {
  const sizes: number[] = [];
  let offset = start;
  while (sizes.length < count) {
    if (offset + ENTRY_HEADER_BYTES > view.byteLength || view.getUint32(offset, true) !== ENTRY_SIGNATURE) return null;
    const size = view.getUint32(offset + ENTRY_UNPACKED_SIZE, true);
    if (size === ZIP64_MARK) return null;
    sizes.push(size);
    const variable =
      view.getUint16(offset + ENTRY_NAME_LENGTH, true) +
      view.getUint16(offset + ENTRY_EXTRA_LENGTH, true) +
      view.getUint16(offset + ENTRY_COMMENT_LENGTH, true);
    offset += ENTRY_HEADER_BYTES + variable;
  }
  return sizes;
}

/** The total unpacked size the package's directory declares, or null when it has no readable directory. */
export function zipUnpackedBytes(bytes: Uint8Array): number | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const end = endRecordAt(view);
  if (end < 0) return null;
  const start = view.getUint32(end + END_DIRECTORY_OFFSET, true);
  const sizes = entrySizes(view, start, view.getUint16(end + END_ENTRY_COUNT, true));
  return sizes === null ? null : sizes.reduce((total, size) => total + size, 0);
}
