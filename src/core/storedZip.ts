// A zip archive of stored (uncompressed) entries, written in the order given: an OpenDocument package needs its
// `mimetype` first and stored, which SheetJS's zip writer cannot promise, as it sorts the entries. Pure; every entry is
// dated 1980-01-01, so the same parts give the same bytes.

export interface ZipEntry {
  path: string;
  content: Uint8Array;
}

const LOCAL_HEADER = 0x04034b50;
const CENTRAL_HEADER = 0x02014b50;
const END_OF_DIRECTORY = 0x06054b50;
const VERSION_NEEDED = 20;
const UTF8_NAMES = 0x0800;
const STORED = 0;
// MS-DOS date 1980-01-01: (year - 1980) << 9 | month << 5 | day.
const DOS_DATE = (1 << 5) | 1;
const LOCAL_HEADER_BYTES = 30;
const CENTRAL_HEADER_BYTES = 46;
const END_BYTES = 22;
const MAX_UINT32 = 0xffffffff;
const MAX_ENTRIES = 0xffff;
const CRC_POLYNOMIAL = 0xedb88320;
const BYTE_VALUES = 256;
const BITS_PER_BYTE = 8;

const CRC_TABLE: readonly number[] = Array.from({ length: BYTE_VALUES }, (_, byte) =>
  Array.from({ length: BITS_PER_BYTE }).reduce<number>((crc) => (crc & 1 ? (crc >>> 1) ^ CRC_POLYNOMIAL : crc >>> 1), byte),
);

/** The CRC-32 a zip entry records for `bytes`. */
export function crc32(bytes: Uint8Array): number {
  let crc = MAX_UINT32;
  for (const byte of bytes) crc = (CRC_TABLE[(crc ^ byte) & (BYTE_VALUES - 1)] ?? 0) ^ (crc >>> BITS_PER_BYTE);
  return (crc ^ MAX_UINT32) >>> 0;
}

interface Placed {
  name: Uint8Array;
  content: Uint8Array;
  crc: number;
  offset: number;
}

/** The fields a local header and a central header share, from `version needed` to the name's length. */
function writeShared(view: DataView, at: number, { name, content, crc }: Placed): void {
  [VERSION_NEEDED, UTF8_NAMES, STORED, 0, DOS_DATE].forEach((field, index) => view.setUint16(at + index * 2, field, true));
  [crc, content.length, content.length].forEach((field, index) => view.setUint32(at + 10 + index * 4, field, true));
  view.setUint16(at + 22, name.length, true);
}

function localHeader(placed: Placed): Uint8Array {
  const header = new Uint8Array(LOCAL_HEADER_BYTES + placed.name.length);
  const view = new DataView(header.buffer);
  view.setUint32(0, LOCAL_HEADER, true);
  writeShared(view, 4, placed);
  header.set(placed.name, LOCAL_HEADER_BYTES);
  return header;
}

function centralHeader(placed: Placed): Uint8Array {
  const header = new Uint8Array(CENTRAL_HEADER_BYTES + placed.name.length);
  const view = new DataView(header.buffer);
  view.setUint32(0, CENTRAL_HEADER, true);
  view.setUint16(4, VERSION_NEEDED, true);
  writeShared(view, 6, placed);
  view.setUint32(42, placed.offset, true);
  header.set(placed.name, CENTRAL_HEADER_BYTES);
  return header;
}

function endOfDirectory(count: number, directoryBytes: number, directoryOffset: number): Uint8Array {
  const end = new Uint8Array(END_BYTES);
  const view = new DataView(end.buffer);
  view.setUint32(0, END_OF_DIRECTORY, true);
  [0, 0, count, count].forEach((field, index) => view.setUint16(4 + index * 2, field, true));
  view.setUint32(12, directoryBytes, true);
  view.setUint32(16, directoryOffset, true);
  return end;
}

function concatenated(parts: readonly Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  parts.reduce((at, part) => {
    out.set(part, at);
    return at + part.length;
  }, 0);
  return out;
}

/** `entries` as a zip archive, each stored as it is, in the order given. Throws past what a zip without ZIP64 holds. */
export function storedZip(entries: readonly ZipEntry[]): Uint8Array {
  if (entries.length > MAX_ENTRIES) throw new Error(`A zip holds at most ${MAX_ENTRIES} entries without ZIP64`);
  const encoder = new TextEncoder();
  const locals: Uint8Array[] = [];
  const placed = entries.map(({ path, content }) => {
    const offset = locals.reduce((sum, part) => sum + part.length, 0);
    const entry = { name: encoder.encode(path), content, crc: crc32(content), offset };
    locals.push(localHeader(entry), content);
    return entry;
  });
  const directoryOffset = locals.reduce((sum, part) => sum + part.length, 0);
  const directory = placed.map(centralHeader);
  const directoryBytes = directory.reduce((sum, part) => sum + part.length, 0);
  if (directoryOffset + directoryBytes > MAX_UINT32) throw new Error("The file is past the 4 GB a zip holds without ZIP64");
  return concatenated([...locals, ...directory, endOfDirectory(entries.length, directoryBytes, directoryOffset)]);
}
