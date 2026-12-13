// The parts of a cell style that shape its text: a font face and size, an underline, an indent and a rotation, each
// read in the range Excel and ECMA-376 give it; null for anything else. Pure.

/** Excel's longest font name. */
export const MAX_FONT_NAME = 31;
/** Excel's font sizes, in points. */
export const SMALLEST_FONT_SIZE = 1;
export const LARGEST_FONT_SIZE = 409;
/** Excel's deepest indent, in levels. */
export const DEEPEST_INDENT = 250;
/** ECMA-376's `textRotation`: up to this many degrees counter-clockwise, then past a quarter turn clockwise. */
export const LARGEST_ROTATION = 180;
/** ECMA-376's `textRotation` for text stacked one character above the next. */
export const STACKED_TEXT = 255;

// "none" turns off an underline a run of a cell's text would otherwise take from the cell.
export const UNDERLINES = ["single", "double", "none"] as const;
export type Underline = (typeof UNDERLINES)[number];

// Letters (with their marks), digits, spaces and the punctuation font names use: nothing CSS or XML would read as syntax.
const FONT_NAME = /^[\p{L}\p{M}\p{N} ._-]+$/u;
// OOXML reads `_xHHHH_` in a name as the character it codes (ST_Xstring), so a name holding one is not written as is.
const CODED_CHARACTER = /_x[\da-fA-F]{4}_/;

/** A font face name: plain characters only, trimmed, within Excel's length. */
export function readFontName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const name = raw.trim();
  return name.length > 0 && [...name].length <= MAX_FONT_NAME && FONT_NAME.test(name) && !CODED_CHARACTER.test(name) ? name : null;
}

const isNumberIn = (raw: unknown, least: number, most: number): raw is number => typeof raw === "number" && Number.isFinite(raw) && raw >= least && raw <= most;

/** A font size in points, within Excel's range. */
export const readFontSize = (raw: unknown): number | null => (isNumberIn(raw, SMALLEST_FONT_SIZE, LARGEST_FONT_SIZE) ? raw : null);

/** An underline Excel draws under the text itself, single or double, or none. */
export const readUnderline = (raw: unknown): Underline | null => UNDERLINES.find((line) => line === raw) ?? null;

/** An indent, in whole levels within Excel's range. */
export const readIndent = (raw: unknown): number | null => (isNumberIn(raw, 0, DEEPEST_INDENT) && Number.isInteger(raw) ? raw : null);

/** A text rotation as ECMA-376 gives it: whole degrees up to half a turn, or stacked text. */
export function readRotation(raw: unknown): number | null {
  if (raw === STACKED_TEXT) return STACKED_TEXT;
  return isNumberIn(raw, 0, LARGEST_ROTATION) && Number.isInteger(raw) ? raw : null;
}
