// OOXML writes a character XML cannot hold as `_xHHHH_` (ST_Xstring): this reads such a text back, and writes one. Pure.

const HEX = 16;

/** `text` with each `_xHHHH_` read as the character it codes: `_x000a_` is a line break. */
export const decodedCharacters = (text: string): string =>
  text.replace(/_x([\da-fA-F]{4})_/g, (_, code: string) => String.fromCharCode(Number.parseInt(code, HEX)));

const CODE_DIGITS = 4;
// What a text codes: a character XML 1.0 cannot hold, a carriage return (as SheetJS does) and any `_xHHHH`'s underscore (SheetJS reads `_XHHHH_` too).
const CODED = /_(?=[xX][\da-fA-F]{4})|[^\t\n\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu;

/** `character` as `_xHHHH_`. */
const codeOf = (character: string): string => `_x${character.charCodeAt(0).toString(HEX).toUpperCase().padStart(CODE_DIGITS, "0")}_`;

const CODE_START = /^_[xX][\da-fA-F]{4}/;
// The most of a code's start a text can end with and still need what follows to finish it: `_xHHH`.
const SPLIT_CODE_LENGTH = 5;
/** How much of the text after a run encodedCharacters needs to see. */
export const CODE_LOOKAHEAD = SPLIT_CODE_LENGTH;

/** Where in `text` an underscore starts a code that `following` finishes, or -1 for none. */
function splitCodeStart(text: string, following: string): number {
  const from = Math.max(0, text.length - SPLIT_CODE_LENGTH);
  const places = Array.from({ length: text.length - from }, (_, step) => from + step);
  return places.find((place) => text[place] === "_" && CODE_START.test(`${text.slice(place)}${following}`)) ?? -1;
}

/** `text` with each character XML or decodedCharacters would not read back as itself written as its code: `_x0041_`
 *  is written `_x005F_x0041_`. `following` is the text read straight after it, as SheetJS decodes a string's runs
 *  joined, so an underscore that `following` makes a code's start is coded too. */
export function encodedCharacters(text: string, following = ""): string {
  const split = following === "" ? -1 : splitCodeStart(text, following);
  if (split < 0) return text.replace(CODED, codeOf);
  return `${text.slice(0, split).replace(CODED, codeOf)}${codeOf("_")}${text.slice(split + 1).replace(CODED, codeOf)}`;
}
