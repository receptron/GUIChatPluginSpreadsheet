// The entries at the root of an OLE compound file ([MS-CFB]), the container of an .xls workbook: their names, and
// a stream's bytes. Every sector chain is followed at most once per sector, so a chain that loops or a directory
// that points at itself cannot make reading take longer than the file is long. Pure.

export interface CfbRoot {
  /** The names of the entries directly in the root storage, streams and storages alike. */
  names: string[];
  /** The bytes of the root stream named `name` (in any case), or null when there is none. */
  stream: (name: string) => Uint8Array | null;
}

const SIGNATURE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const HEADER_BYTES = 512;
// Header fields ([MS-CFB] 2.2).
const MAJOR_VERSION = 26;
const SECTOR_SHIFT = 30;
const FIRST_DIRECTORY = 48;
const MINI_CUTOFF_FIELD = 56;
const FIRST_MINI_FAT = 60;
const FIRST_DIFAT = 68;
const HEADER_DIFAT = 76;
const HEADER_DIFAT_ENTRIES = 109;
const SECTOR_SHIFTS: Readonly<Record<number, number>> = { 3: 9, 4: 12 };
const MINI_SECTOR_BYTES = 64;
const MINI_CUTOFF = 4096;
// Sector numbers above this one mark a chain's end or a special sector.
const MAX_REGULAR_SECTOR = 0xfffffffa;
const ENTRY_BYTES = 128;
// Directory entry fields ([MS-CFB] 2.6).
const NAME_LENGTH = 64;
const ENTRY_TYPE = 66;
const LEFT_SIBLING = 68;
const RIGHT_SIBLING = 72;
const CHILD = 76;
const START_SECTOR = 116;
const STREAM_SIZE = 120;
const STREAM_TYPE = 2;
const NO_ENTRY = 0xffffffff;
const WORD_BYTES = 4;

interface Container {
  view: DataView;
  sectorBytes: number;
  sectorCount: number;
  fat: (sector: number) => number;
}

const u32 = (view: DataView, offset: number): number => (offset + WORD_BYTES <= view.byteLength ? view.getUint32(offset, true) : NO_ENTRY);

const sectorOffset = (container: Container, sector: number): number => (sector + 1) * container.sectorBytes;

/** The sectors of the chain from `start`, `next` giving each one's successor; it stops at the end mark, at a
 *  sector out of range, or at one already taken, so it takes at most `limit` steps. */
export function sectorChain(start: number, next: (sector: number) => number, limit: number): number[] {
  const chain: number[] = [];
  const taken = new Set<number>();
  let sector = start;
  while (sector <= MAX_REGULAR_SECTOR && sector < limit && !taken.has(sector)) {
    taken.add(sector);
    chain.push(sector);
    sector = next(sector);
  }
  return chain;
}

/** The FAT's sectors: the header's DIFAT entries, then those of the DIFAT sector chain. */
function fatSectors(view: DataView, sectorBytes: number, sectorCount: number): number[] {
  const perSector = sectorBytes / WORD_BYTES - 1;
  const inHeader = Array.from({ length: HEADER_DIFAT_ENTRIES }, (_, index) => u32(view, HEADER_DIFAT + index * WORD_BYTES));
  const nextDifat = (sector: number): number => u32(view, (sector + 1) * sectorBytes + perSector * WORD_BYTES);
  const inChain = sectorChain(u32(view, FIRST_DIFAT), nextDifat, sectorCount).flatMap((sector) =>
    Array.from({ length: perSector }, (_, index) => u32(view, (sector + 1) * sectorBytes + index * WORD_BYTES)),
  );
  return [...inHeader, ...inChain].filter((sector) => sector <= MAX_REGULAR_SECTOR && sector < sectorCount);
}

/** The container's sector size and FAT, or null when `bytes` do not start with a compound file header. */
function containerOf(bytes: Uint8Array): Container | null {
  if (bytes.length < HEADER_BYTES || !SIGNATURE.every((byte, index) => bytes[index] === byte)) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const shift = SECTOR_SHIFTS[view.getUint16(MAJOR_VERSION, true)];
  if (shift === undefined || view.getUint16(SECTOR_SHIFT, true) !== shift) return null;
  const sectorBytes = 2 ** shift;
  // A last sector the file cuts short still counts, as SheetJS reads it.
  const sectorCount = Math.ceil(bytes.length / sectorBytes) - 1;
  const fatList = fatSectors(view, sectorBytes, sectorCount);
  const perSector = sectorBytes / WORD_BYTES;
  const fat = (sector: number): number => {
    const fatSector = fatList[Math.floor(sector / perSector)];
    return fatSector === undefined ? NO_ENTRY : u32(view, (fatSector + 1) * sectorBytes + (sector % perSector) * WORD_BYTES);
  };
  return { view, sectorBytes, sectorCount, fat };
}

/** The bytes of the pieces `ranges` of `source` (start and end offsets, clipped to it), joined. */
function joinedRanges(source: Uint8Array, ranges: readonly (readonly [number, number])[]): Uint8Array {
  const pieces = ranges.map(([from, to]) => source.subarray(from, to));
  const out = new Uint8Array(pieces.reduce((total, piece) => total + piece.length, 0));
  pieces.reduce((offset, piece) => {
    out.set(piece, offset);
    return offset + piece.length;
  }, 0);
  return out;
}

/** The bytes of the sectors of the chain from `start`, joined. */
function chainBytes(container: Container, start: number): Uint8Array {
  const source = new Uint8Array(container.view.buffer, container.view.byteOffset, container.view.byteLength);
  const ranges = sectorChain(start, container.fat, container.sectorCount).map((sector): [number, number] => {
    const from = sectorOffset(container, sector);
    return [from, from + container.sectorBytes];
  });
  return joinedRanges(source, ranges);
}

export interface DirectoryEntry {
  name: string;
  type: number;
  left: number;
  right: number;
  child: number;
  start: number;
  size: number;
}

function entryAt(directory: DataView, index: number): DirectoryEntry {
  const at = index * ENTRY_BYTES;
  const nameBytes = Math.min(Math.max(directory.getUint16(at + NAME_LENGTH, true) - 2, 0), NAME_LENGTH);
  const name = new TextDecoder("utf-16le").decode(new Uint8Array(directory.buffer, directory.byteOffset + at, nameBytes));
  return {
    name,
    type: directory.getUint8(at + ENTRY_TYPE),
    left: directory.getUint32(at + LEFT_SIBLING, true),
    right: directory.getUint32(at + RIGHT_SIBLING, true),
    child: directory.getUint32(at + CHILD, true),
    start: directory.getUint32(at + START_SECTOR, true),
    size: directory.getUint32(at + STREAM_SIZE, true),
  };
}

/** The entries of the root storage: the tree under the root entry's child, walked through left and right
 *  siblings, each entry visited once. */
export function rootEntries(entries: readonly DirectoryEntry[]): DirectoryEntry[] {
  const visited = new Set<number>();
  const pending = [entries[0]?.child ?? NO_ENTRY];
  const found: DirectoryEntry[] = [];
  while (pending.length > 0) {
    const index = pending.pop() ?? NO_ENTRY;
    const entry = entries[index];
    if (entry === undefined || visited.has(index)) continue;
    visited.add(index);
    found.push(entry);
    pending.push(entry.left, entry.right);
  }
  return found;
}

/** The bytes of a stream entry: from the FAT for a large stream, from the root's mini stream for a small one. */
function streamBytes(container: Container, entries: readonly DirectoryEntry[], entry: DirectoryEntry): Uint8Array {
  if (entry.size >= MINI_CUTOFF) return chainBytes(container, entry.start).subarray(0, entry.size);
  const miniStream = chainBytes(container, entries[0]?.start ?? NO_ENTRY);
  const miniFat = new DataView(chainBytes(container, u32(container.view, FIRST_MINI_FAT)).buffer);
  const nextMini = (sector: number): number => u32(miniFat, sector * WORD_BYTES);
  const chain = sectorChain(entry.start, nextMini, Math.ceil(miniStream.length / MINI_SECTOR_BYTES));
  const ranges = chain.map((sector): [number, number] => [sector * MINI_SECTOR_BYTES, (sector + 1) * MINI_SECTOR_BYTES]);
  return joinedRanges(miniStream, ranges).subarray(0, entry.size);
}

/** The root entries of the compound file `bytes`, or null when it is not one: no signature, an unknown version,
 *  a mini-stream cutoff other than the format's, or no directory. */
export function cfbRoot(bytes: Uint8Array): CfbRoot | null {
  const container = containerOf(bytes);
  if (container === null || u32(container.view, MINI_CUTOFF_FIELD) !== MINI_CUTOFF) return null;
  const directory = chainBytes(container, u32(container.view, FIRST_DIRECTORY));
  const view = new DataView(directory.buffer, directory.byteOffset, directory.byteLength);
  const entries = Array.from({ length: Math.floor(directory.length / ENTRY_BYTES) }, (_, index) => entryAt(view, index));
  if (entries.length === 0) return null;
  const root = rootEntries(entries);
  const stream = (name: string): Uint8Array | null => {
    const entry = root.find((candidate) => candidate.type === STREAM_TYPE && candidate.name.toUpperCase() === name.toUpperCase());
    return entry === undefined ? null : streamBytes(container, entries, entry);
  };
  return { names: root.map((entry) => entry.name), stream };
}
