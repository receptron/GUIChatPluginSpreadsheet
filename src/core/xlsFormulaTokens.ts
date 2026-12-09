// The tokens of a BIFF8 formula ([MS-XLS] 2.5.198), found exactly where SheetJS's reader (`parse_Rgce`) finds
// them, and whether the formula's extra data can be read without SheetJS looping past it. Pure: the bytes in.

/** A formula's tokens by kind (their first byte, an operand's class folded to its base kind, and for an extended
 *  or attribute token its second byte as well), and whether a token's own table runs past the bytes (SheetJS
 *  would loop over it regardless). */
export interface FormulaTokens {
  kinds: number[];
  overruns: boolean;
}

export const PTG_EXP = 0x01;
const PTG_STR = 0x17;
const PTG_EXTENDED = 0x18;
const PTG_ATTR = 0x19;
export const PTG_ARRAY = 0x20;
export const PTG_MEM_AREA = 0x26;
const ATTR_CHOOSE = 0x04;
const WORD = 2;
const BYTE_BITS = 8;
// A token SheetJS reads to the end of the formula, after which it reads none.
const TO_END = -1;

// Bytes of each base token SheetJS reads in a BIFF8 formula. A kind not listed stops its reading.
const TOKEN_BYTES: ReadonlyMap<number, number> = new Map([
  [0x01, 5],
  [0x02, TO_END],
  ...Array.from({ length: 0x16 - 0x03 + 1 }, (_, index): [number, number] => [0x03 + index, 1]),
  [0x1a, 11],
  [0x1b, 5],
  [0x1c, 2],
  [0x1d, 2],
  [0x1e, 3],
  [0x1f, 9],
  [0x20, 8],
  [0x21, 3],
  [0x22, 4],
  [0x23, 5],
  [0x24, 5],
  [0x25, 9],
  [0x26, 7],
  [0x27, TO_END],
  [0x28, TO_END],
  [0x29, 3],
  [0x2a, 5],
  [0x2b, 9],
  [0x2c, 5],
  [0x2d, 9],
  [0x2e, 3],
  [0x2f, 3],
  [0x39, 7],
  [0x3a, 7],
  [0x3b, 11],
  [0x3c, 7],
  [0x3d, 11],
]);
// SheetJS reads these operand kinds of the value and array classes as their reference-class kind.
const CLASS_ALIASES: ReadonlyMap<number, number> = new Map([
  ...Array.from({ length: 0x10 }, (_, index): [number, number][] => [
    [0x40 + index, 0x20 + index],
    [0x60 + index, 0x20 + index],
  ]).flat(),
  ...[0x58, 0x78].map((kind): [number, number] => [kind, 0x22]),
  ...Array.from({ length: 5 }, (_, index): [number, number][] => [
    [0x59 + index, 0x39 + index],
    [0x79 + index, 0x39 + index],
  ]).flat(),
]);
// Bytes of the extended (0x18) and attribute (0x19) tokens by their second byte. SheetJS throws on meeting the
// extra data of a list or of the extended tokens STOPPING_EXTRA names, which ends its reading.
const EXTENDED_BYTES: ReadonlyMap<number, number> = new Map([0x01, 0x02, 0x03, 0x06, 0x07, 0x0a, 0x0b, 0x0d, 0x0f, 0x10, 0x1d].map((sub) => [sub, 6]));
const LIST_TOKEN = 0x19;
const STOPPING_EXTRA: ReadonlySet<number> = new Set([0x19, 0x0b, 0x0d, 0x0f].map((sub) => (PTG_EXTENDED << BYTE_BITS) | sub));
const LIST_BYTES = 14;
const ATTR_BYTES = 4;
const ATTR_KINDS: ReadonlySet<number> = new Set([0x00, 0x01, 0x02, 0x08, 0x10, 0x20, 0x21, 0x40, 0x41, 0x80]);

/** The 16-bit word at `at`, or null when a byte of it is past the bytes, where SheetJS reads NaN. */
const wordAt = (bytes: Uint8Array, at: number): number | null => {
  const low = bytes[at];
  const high = bytes[at + 1];
  return low === undefined || high === undefined ? null : low | (high << BYTE_BITS);
};

const baseKind = (kind: number): number => CLASS_ALIASES.get(kind) ?? kind;

/** The bytes of a string token: its length, its flags, then one or two bytes a character. */
const stringBytes = (bytes: Uint8Array, at: number): number => 3 + (bytes[at + 1] ?? 0) * (bytes[at + 2] ? 2 : 1);

/** The bytes of a CHOOSE attribute: the token, then a jump table of one more entry than its count (none when the
 *  count is past the bytes, since SheetJS then loops over no entries). */
const chooseTable = (bytes: Uint8Array, at: number): number => {
  const count = wordAt(bytes, at + WORD);
  return count === null ? 0 : WORD * (count + 1);
};

function extendedBytes(bytes: Uint8Array, at: number): number | null {
  const sub = bytes[at + 1] ?? -1;
  if (bytes[at] === PTG_EXTENDED) return sub === LIST_TOKEN ? LIST_BYTES : (EXTENDED_BYTES.get(sub) ?? null);
  if (sub === ATTR_CHOOSE) return ATTR_BYTES + chooseTable(bytes, at);
  return ATTR_KINDS.has(sub) ? ATTR_BYTES : null;
}

/** The kind of the token at `at`: an extended or attribute token's two bytes, another's base kind. */
const kindAt = (bytes: Uint8Array, at: number): number => {
  const first = bytes[at] ?? 0;
  return first === PTG_EXTENDED || first === PTG_ATTR ? (first << BYTE_BITS) | (bytes[at + 1] ?? 0) : baseKind(first);
};

/** The bytes of the token at `at`, TO_END for one SheetJS reads to the formula's end, or null where it stops. */
function tokenBytes(bytes: Uint8Array, at: number): number | null {
  const kind = bytes[at];
  if (kind === undefined) return null;
  if (kind === PTG_STR) return stringBytes(bytes, at);
  if (kind === PTG_EXTENDED || kind === PTG_ATTR) return extendedBytes(bytes, at);
  return TOKEN_BYTES.get(baseKind(kind)) ?? null;
}

/** The tokens of the formula of `length` bytes at `start` in `bytes`. As SheetJS does, a token that runs past the
 *  formula's end is followed by the tokens after it until one it does not know or the end of `bytes`. */
export function formulaTokens(bytes: Uint8Array, start: number, length: number): FormulaTokens {
  const end = start + length;
  const kinds: number[] = [];
  let overruns = false;
  let at = start;
  while (at !== end) {
    const size = tokenBytes(bytes, at);
    if (size === null) break;
    kinds.push(kindAt(bytes, at));
    if (size === TO_END) break;
    overruns ||= bytes[at] === PTG_ATTR && chooseTable(bytes, at) > 0 && at + size > bytes.length;
    at += size;
  }
  return { kinds, overruns };
}

const SER_HEADER = 1;
const SER_FIXED = 8;
const SER_STRING = 0x02;
const SER_FIXED_KINDS: ReadonlySet<number> = new Set([0x00, 0x01, 0x04, 0x10, 0x25]);
const ARRAY_HEADER = 3;
const REFERENCE_BYTES = 8;

/** Where SheetJS's reading of extra data stands: at an offset, stopped (it threw), or lost (its offset became
 *  NaN, after which a reference list is read without end). */
type ExtraPlace = number | "stopped" | "lost";

/** Where the array-constant value at `at` ends, as SheetJS reads it. */
function valueEnd(bytes: Uint8Array, at: number): ExtraPlace {
  const kind = bytes[at];
  if (kind === undefined || (kind !== SER_STRING && !SER_FIXED_KINDS.has(kind))) return "stopped";
  if (kind !== SER_STRING) return at + SER_HEADER + SER_FIXED;
  const length = wordAt(bytes, at + SER_HEADER);
  if (length === null) return "lost";
  const start = at + SER_HEADER + WORD + 1;
  return length === 0 ? start : start + length * (bytes[at + SER_HEADER + WORD] === 0 ? 1 : 2);
}

/** Where an array constant's values end. Each value is read where the one before it ended, and one past the
 *  bytes stops the reading, so the walk is no longer than the bytes. */
function arrayEnd(bytes: Uint8Array, at: number): ExtraPlace {
  const columns = bytes[at];
  const rows = wordAt(bytes, at + 1);
  if (columns === undefined || rows === null) return "stopped";
  const count = (columns + 1) * (rows + 1);
  let place: ExtraPlace = at + ARRAY_HEADER;
  let read = 0;
  while (read < count && typeof place === "number") {
    place = valueEnd(bytes, place);
    read += 1;
  }
  return read < count && place === "lost" ? "stopped" : place;
}

/** Where a reference list ends, or null when SheetJS would loop past the bytes: its count past them (NaN, so
 *  without end), or its references. */
function referencesEnd(bytes: Uint8Array, at: number): number | null {
  const count = wordAt(bytes, at);
  if (count === null) return null;
  const end = at + WORD + count * REFERENCE_BYTES;
  return count > 0 && end > bytes.length ? null : end;
}

/** False when SheetJS, reading the extra data at `start` of a formula of `kinds`, would loop over a reference
 *  list past `bytes`. It stops (throwing) at extra data it cannot read, after which nothing more is read. */
export function extraDataFits(bytes: Uint8Array, start: number, kinds: readonly number[]): boolean {
  let place: ExtraPlace = start;
  for (const kind of kinds) {
    if (place === "stopped" || STOPPING_EXTRA.has(kind)) return true;
    if (kind === PTG_ARRAY) place = place === "lost" ? "stopped" : arrayEnd(bytes, place);
    else if (kind === PTG_MEM_AREA) {
      const end: number | null = place === "lost" ? null : referencesEnd(bytes, place);
      if (end === null) return false;
      place = end;
    }
  }
  return true;
}
