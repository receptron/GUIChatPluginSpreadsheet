// A value as JSON that stays on one line for every reader: the line breaks `JSON.stringify` leaves as they are
// (U+0085, U+2028, U+2029) are escaped too, so a name cannot start a line of its own in a reply. Pure.

const LINE_BREAKS = /[\u0085\u2028\u2029]/g;
const HEX = 16;
const ESCAPE_DIGITS = 4;

/** `value` as one line of JSON, parsing back to the same value. */
export const oneLineJson = (value: unknown): string =>
  JSON.stringify(value).replace(LINE_BREAKS, (character) => `\\u${character.charCodeAt(0).toString(HEX).padStart(ESCAPE_DIGITS, "0")}`);
