// What makes a BIFF8 record SheetJS reads unsafe to give it: SheetJS trusts the counts and lengths in a record and
// loops over them past the record's end, or (where a count is past the end and reads as NaN) without end. Each
// check answers, for one record kind, why the record cannot be read, or null when it can. Pure.

import { extraDataFits, formulaTokens, PTG_EXP } from "./xlsFormulaTokens";

/** Why a record cannot be read, or null when it can. `body` is its data with its CONTINUE records'. */
export type RecordCheck = (body: Uint8Array) => string | null;

const BYTE_BITS = 8;
const EMPTY_FORMULA = 0xffff;

const wordAt = (body: Uint8Array, at: number): number | null => {
  const low = body[at];
  const high = body[at + 1];
  return low === undefined || high === undefined ? null : low | (high << BYTE_BITS);
};

/** Where a string of `count` characters whose flag byte is at `flagAt` ends: one byte a character when the flag
 *  is zero (SheetJS reads any other flag as two-byte characters). */
const charactersEnd = (body: Uint8Array, flagAt: number, count: number): number => flagAt + 1 + count * (body[flagAt] === 0 ? 1 : 2);

/** Where a string with a two-byte length at `at` ends, or null when its length is past the record. */
export function longStringEnd(body: Uint8Array, at: number): number | null {
  const count = wordAt(body, at);
  if (count === null) return null;
  return count === 0 ? at + 3 : charactersEnd(body, at + 2, count);
}

/** Where a string with a one-byte length at `at` ends: SheetJS reads a nonzero flag as two-byte characters. */
const shortStringEnd = (body: Uint8Array, at: number): number => at + 2 + (body[at] ?? 0) * (body[at + 1] ? 2 : 1);

const STRING_PAST_END = "a string longer than its record";

/** A check that the string at `at` (with a two-byte length) ends within the record. */
export const longStringFits =
  (at: number): RecordCheck =>
  (body) => {
    const end = longStringEnd(body, at);
    return end !== null && end <= body.length ? null : STRING_PAST_END;
  };

/** A check that the string at `at` (with a one-byte length) ends within the record. */
export const shortStringFits =
  (at: number): RecordCheck =>
  (body) =>
    shortStringEnd(body, at) <= body.length ? null : STRING_PAST_END;

/** A check that the record holds its fixed fields, `bytes` long. */
export const holds =
  (bytes: number): RecordCheck =>
  (body) =>
    body.length >= bytes ? null : "a record shorter than its fields";

/** Why the formula of `length` bytes at `start` cannot be read: a CHOOSE table or a reference list SheetJS would
 *  read past the record, or a shared-formula reference anywhere Excel does not write one (`expFirst` allows one
 *  as the first token, as a cell formula has). */
export function formulaProblem(body: Uint8Array, start: number, length: number, expFirst: boolean): string | null {
  const { kinds, overruns } = formulaTokens(body, start, length);
  if (overruns) return "a formula whose CHOOSE table is longer than its record";
  if (kinds.some((kind, index) => kind === PTG_EXP && !(expFirst && index === 0))) return "a formula referring to a shared formula where Excel writes none";
  const extraRead = body.length !== start + length;
  return extraRead && !extraDataFits(body, start + length, kinds) ? "a formula whose reference list is longer than its record" : null;
}

/** A check of a formula record whose length is at `lengthAt` and tokens follow it; `fixedEmpty` when a length of
 *  0xFFFF means no formula (as SheetJS reads cell and array formulas). */
export const formulaFits =
  (lengthAt: number, expFirst: boolean, fixedEmpty: boolean): RecordCheck =>
  (body) => {
    const length = wordAt(body, lengthAt);
    if (length === null) return "a formula record shorter than its fields";
    if (fixedEmpty && length === EMPTY_FORMULA) return null;
    return formulaProblem(body, lengthAt + 2, length, expFirst);
  };

// A defined name ([MS-XLS] 2.4.150): its name's length at 3, its formula's at 4, its name's flag byte at 14.
const NAME_LENGTH = 3;
const NAME_FORMULA_LENGTH = 4;
const NAME_TEXT = 14;

/** A defined name: its name within the record, and its formula, which SheetJS reads when the record holds more. */
export const nameFits: RecordCheck = (body) => {
  if (body.length < NAME_TEXT) return "a record shorter than its fields";
  const textEnd = charactersEnd(body, NAME_TEXT, body[NAME_LENGTH] ?? 0);
  if (textEnd > body.length) return STRING_PAST_END;
  const length = wordAt(body, NAME_FORMULA_LENGTH) ?? 0;
  return length === 0 || textEnd === body.length ? null : formulaProblem(body, textEnd, length, false);
};

// An external-workbook reference ([MS-XLS] 2.4.271): its path's length at 2 (or a mark for this workbook or an
// add-in), the path from 4, then sheet names to the record's end.
const SUPBOOK_PATH_LENGTH = 2;
const SUPBOOK_PATH = 4;
const SELF_MARKS: ReadonlySet<number> = new Set([0x0401, 0x3a01]);
const MAX_PATH_LENGTH = 0xff;

/** Where each string after `at` ends, up to the record's end; null when one is past it. */
function stringsEnd(body: Uint8Array, at: number): number | null {
  let place = at;
  while (place < body.length) {
    const end = longStringEnd(body, place);
    if (end === null || end > body.length) return null;
    place = end;
  }
  return place;
}

/** An external-workbook reference: its path and sheet names within the record. */
export const externalBookFits: RecordCheck = (body) => {
  const length = wordAt(body, SUPBOOK_PATH_LENGTH);
  if (length === null) return "a record shorter than its fields";
  if (SELF_MARKS.has(length) || length < 1 || length > MAX_PATH_LENGTH) return null;
  const pathEnd = charactersEnd(body, SUPBOOK_PATH, length);
  return pathEnd <= body.length && stringsEnd(body, pathEnd) !== null ? null : STRING_PAST_END;
};

// A text cell ([MS-XLS] 2.4.148): its cell fields take seven bytes when the record is seven long, else six.
const CELL_FIELDS = 6;
const SHORT_CELL_RECORD = 7;

/** A text cell: its text within the record. */
export const labelFits: RecordCheck = (body) => longStringFits(body.length === SHORT_CELL_RECORD ? SHORT_CELL_RECORD : CELL_FIELDS)(body);

// A rich-text cell ([MS-XLS] 2.4.220): its text's length at 6, its flag byte at 8.
const RICH_LENGTH = 6;
const RICH_FLAG = 8;

/** A rich-text cell: its text within the record. */
export const richLabelFits: RecordCheck = (body) => {
  const length = wordAt(body, RICH_LENGTH);
  return length !== null && charactersEnd(body, RICH_FLAG, length) <= body.length ? null : STRING_PAST_END;
};
