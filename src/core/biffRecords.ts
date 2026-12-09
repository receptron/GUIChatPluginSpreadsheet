// The records of an .xls workbook's BIFF stream ([MS-XLS] 2.1.4), each with the CONTINUE records SheetJS joins to
// it, walked once from start to end. Pure.

export interface BiffRecord {
  type: number;
  /** Where the record's header starts in the stream. */
  offset: number;
  /** Where the record and the CONTINUE records joined to it end in the stream. */
  end: number;
  /** The record's data followed by that of the joined CONTINUE records, as SheetJS reads it. */
  body: Uint8Array;
  /** Where the header of each joined CONTINUE record starts. */
  continues: number[];
}

const HEADER_BYTES = 4;
// The CONTINUE record types SheetJS joins to the record before them, and the bytes of their data it skips.
const CONTINUE_SKIPS: ReadonlyMap<number, number> = new Map([
  [0x003c, 0],
  [0x043c, 0],
  [0x0812, 4],
  [0x0875, 12],
  [0x087f, 12],
]);

const typeAt = (stream: Uint8Array, offset: number): number => (stream[offset] ?? 0) | ((stream[offset + 1] ?? 0) << 8);

/** Where the record whose header is at `offset` ends: its declared length past the header, within the stream. */
const recordEnd = (stream: Uint8Array, offset: number): number => Math.min(offset + HEADER_BYTES + typeAt(stream, offset + 2), stream.length);

/** The data of the record at `offset`, less what its type skips. */
const dataOf = (stream: Uint8Array, offset: number, skip: number): Uint8Array =>
  stream.subarray(Math.min(offset + HEADER_BYTES + skip, recordEnd(stream, offset)), recordEnd(stream, offset));

/** The CONTINUE records after the record at `offset`: their offsets, up to the first record of another type. */
function continuesAfter(stream: Uint8Array, offset: number): number[] {
  const found: number[] = [];
  let next = recordEnd(stream, offset);
  while (next + HEADER_BYTES <= stream.length && CONTINUE_SKIPS.has(typeAt(stream, next))) {
    found.push(next);
    next = recordEnd(stream, next);
  }
  return found;
}

function joined(pieces: readonly Uint8Array[]): Uint8Array {
  if (pieces.length === 1) return pieces[0] ?? new Uint8Array();
  const out = new Uint8Array(pieces.reduce((total, piece) => total + piece.length, 0));
  pieces.reduce((at, piece) => {
    out.set(piece, at);
    return at + piece.length;
  }, 0);
  return out;
}

/** The record whose header is at `offset`, with its CONTINUE records. */
export function biffRecordAt(stream: Uint8Array, offset: number): BiffRecord {
  const continues = continuesAfter(stream, offset);
  const pieces = [dataOf(stream, offset, 0), ...continues.map((at) => dataOf(stream, at, CONTINUE_SKIPS.get(typeAt(stream, at)) ?? 0))];
  const last = continues.at(-1) ?? offset;
  return { type: typeAt(stream, offset), offset, end: recordEnd(stream, last), body: joined(pieces), continues };
}

/** Calls `visit` with each record of `stream` in order, CONTINUE records joined to the one before them. A last
 *  record whose header the stream cuts short is left out; one whose data it cuts short is given what there is. */
export function forEachBiffRecord(stream: Uint8Array, visit: (record: BiffRecord) => void): void {
  let offset = 0;
  while (offset + HEADER_BYTES <= stream.length) {
    const record = biffRecordAt(stream, offset);
    visit(record);
    offset = record.end;
  }
}
