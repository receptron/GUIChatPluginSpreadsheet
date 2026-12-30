// Zip packages written byte by byte, so a test can give a part headers that disagree, as a crafted file would.
// A part written with the data-descriptor flag carries its sizes after its data, signature first, as LibreOffice
// and Google Sheets write them.

import { deflateRawSync } from "node:zlib";
import * as XLSX from "xlsx";
import { zipParts } from "../../src/core/zipParts.js";

const LOCAL_SIGNATURE = 0x04034b50;
const ENTRY_SIGNATURE = 0x02014b50;
const END_SIGNATURE = 0x06054b50;
const DESCRIPTOR_SIGNATURE = 0x08074b50;
const LOCAL_HEADER_BYTES = 30;
const ENTRY_HEADER_BYTES = 46;
const END_RECORD_BYTES = 22;
const DESCRIPTOR_BYTES = 16;
const VERSION = 20;
export const DEFLATED = 8;
export const STORED = 0;
export const DATA_DESCRIPTOR_FLAG = 8;
const ZIP64_EXTRA_ID = 0x0001;
const EXTRA_HEADER_BYTES = 4;
const ZIP64_SIZES_BYTES = 16;

/** A part as written; unset fields take what a well-formed package holds. */
export interface WrittenPart {
  name: string;
  content: Uint8Array;
  method?: number;
  localMethod?: number;
  flags?: number;
  compressed?: Uint8Array;
  declaredBytes?: number;
  localBytes?: number;
  localExtra?: Uint8Array;
  directoryExtra?: Uint8Array;
  /** The compressed size the directory declares, when it is not the data's. */
  declaredCompressedBytes?: number;
  /** Where the directory says the local header is, when it is not where it was written. */
  localOffset?: number;
  /** The unpacked size the data descriptor declares, when it is not the directory's. */
  descriptorBytes?: number;
}

type SettledPart = Required<Omit<WrittenPart, "localOffset">> & Pick<WrittenPart, "localOffset">;

/** What `part` is written as, with each unset field filled in. */
function settled(part: WrittenPart): SettledPart {
  const method = part.method ?? DEFLATED;
  const flags = part.flags ?? 0;
  const declaredBytes = part.declaredBytes ?? part.content.length;
  const compressed = part.compressed ?? (method === DEFLATED ? new Uint8Array(deflateRawSync(part.content)) : part.content);
  return {
    method,
    flags,
    declaredBytes,
    localMethod: part.localMethod ?? method,
    compressed,
    declaredCompressedBytes: part.declaredCompressedBytes ?? compressed.length,
    localBytes: part.localBytes ?? ((flags & DATA_DESCRIPTOR_FLAG) === 0 ? declaredBytes : 0),
    localExtra: part.localExtra ?? new Uint8Array(),
    directoryExtra: part.directoryExtra ?? new Uint8Array(),
    descriptorBytes: part.descriptorBytes ?? declaredBytes,
    ...part,
  };
}

// Each record below lists its fields at their offsets in APPNOTE.TXT 4.3.7 (local header), 4.3.9 (descriptor),
// 4.3.12 (directory entry), 4.3.16 (end record) and 4.5.3 (zip64 extra).

/** `fields` (offset, value, bytes) written little-endian into a record of `length` bytes. */
function record(length: number, fields: readonly (readonly [number, number, 2 | 4])[]): Uint8Array {
  const bytes = new Uint8Array(length);
  const view = new DataView(bytes.buffer);
  fields.forEach(([offset, value, size]) => (size === 2 ? view.setUint16(offset, value, true) : view.setUint32(offset, value, true)));
  return bytes;
}

/** The local header, name, extra, data and any descriptor of `part`. */
function localPart(part: SettledPart, name: Uint8Array): Uint8Array[] {
  const header = record(LOCAL_HEADER_BYTES, [
    [0, LOCAL_SIGNATURE, 4],
    [4, VERSION, 2],
    [6, part.flags, 2],
    [8, part.localMethod, 2],
    [18, (part.flags & DATA_DESCRIPTOR_FLAG) === 0 ? part.compressed.length : 0, 4],
    [22, part.localBytes, 4],
    [26, name.length, 2],
    [28, part.localExtra.length, 2],
  ]);
  const descriptor = record(DESCRIPTOR_BYTES, [
    [0, DESCRIPTOR_SIGNATURE, 4],
    [8, part.compressed.length, 4],
    [12, part.descriptorBytes, 4],
  ]);
  return [header, name, part.localExtra, part.compressed, ...((part.flags & DATA_DESCRIPTOR_FLAG) === 0 ? [] : [descriptor])];
}

/** The directory entry of `part`, whose local header starts at `offset`. */
function directoryEntry(part: SettledPart, name: Uint8Array, offset: number): Uint8Array[] {
  const header = record(ENTRY_HEADER_BYTES, [
    [0, ENTRY_SIGNATURE, 4],
    [4, VERSION, 2],
    [6, VERSION, 2],
    [8, part.flags, 2],
    [10, part.method, 2],
    [20, part.declaredCompressedBytes, 4],
    [24, part.declaredBytes, 4],
    [28, name.length, 2],
    [30, part.directoryExtra.length, 2],
    [42, part.localOffset ?? offset, 4],
  ]);
  return [header, name, part.directoryExtra];
}

const joined = (chunks: readonly Uint8Array[]): Uint8Array => {
  const bytes = new Uint8Array(chunks.reduce((total, chunk) => total + chunk.length, 0));
  chunks.reduce((at, chunk) => (bytes.set(chunk, at), at + chunk.length), 0);
  return bytes;
};

/** A zip package holding `parts`, in order. */
export function zipPackage(parts: readonly WrittenPart[]): Uint8Array {
  const written = parts.map(settled);
  const names = written.map((part) => new TextEncoder().encode(part.name));
  const locals = written.map((part, index) => joined(localPart(part, names[index])));
  const offsets = locals.map((_, index) => locals.slice(0, index).reduce((total, local) => total + local.length, 0));
  const directory = joined(written.flatMap((part, index) => directoryEntry(part, names[index], offsets[index])));
  const start = offsets.length === 0 ? 0 : offsets[offsets.length - 1] + locals[locals.length - 1].length;
  const end = record(END_RECORD_BYTES, [
    [0, END_SIGNATURE, 4],
    [8, parts.length, 2],
    [10, parts.length, 2],
    [12, directory.length, 4],
    [16, start, 4],
  ]);
  return joined([...locals, directory, end]);
}

/** A zip64 extended-information extra field declaring `size` bytes. */
export function zip64Extra(size: number): Uint8Array {
  return record(EXTRA_HEADER_BYTES + ZIP64_SIZES_BYTES, [
    [0, ZIP64_EXTRA_ID, 2],
    [2, ZIP64_SIZES_BYTES, 2],
    [4, size, 4],
    [12, size, 4],
  ]);
}

/** The parts of the package `bytes` (text parts only), as SheetJS reads them. */
const textParts = (bytes: Uint8Array): WrittenPart[] => {
  const { parts, partText } = zipParts(XLSX.CFB.read(bytes, { type: "array" }));
  return parts.map((name) => ({ name, content: new TextEncoder().encode(partText(name)) }));
};

export const ZEROS_PART = "xl/media/zeros.bin";
const ZEROS_BYTES = 4 * 1024 * 1024;
const ZEROS_DECLARED_BYTES = 1000;

/** The workbook `bytes` (text parts only) with a part whose directory declares a small size while it unpacks to a
 *  large one, its sizes after its data as LibreOffice writes them. SheetJS unpacks it whole, then only warns that the
 *  descriptor's size is not the directory's. */
export function withZerosPart(bytes: Uint8Array): Uint8Array {
  const zeros = {
    name: ZEROS_PART,
    content: new Uint8Array(ZEROS_BYTES),
    flags: DATA_DESCRIPTOR_FLAG,
    declaredBytes: ZEROS_DECLARED_BYTES,
    descriptorBytes: ZEROS_BYTES,
  };
  return zipPackage([...textParts(bytes), zeros]);
}
