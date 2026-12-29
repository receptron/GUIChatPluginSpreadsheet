// Text that stays on one line for every reader, so a name cannot start a line of its own in a reply: JSON with the
// line breaks `JSON.stringify` leaves as they are (U+0085, U+2028, U+2029) escaped too, or any text with every line
// break escaped. Pure.

const LINE_BREAKS = /[\u0085\u2028\u2029]/g;
const ANY_LINE_BREAK = /[\n\r\u0085\u2028\u2029]/g;
const HEX = 16;
const ESCAPE_DIGITS = 4;

const escaped = (character: string): string => `\\u${character.charCodeAt(0).toString(HEX).padStart(ESCAPE_DIGITS, "0")}`;

/** `value` as one line of JSON, parsing back to the same value. */
export const oneLineJson = (value: unknown): string => JSON.stringify(value).replace(LINE_BREAKS, escaped);

/** `text` with every line break written as its \u escape. */
export const oneLineText = (text: string): string => text.replace(ANY_LINE_BREAK, escaped);
