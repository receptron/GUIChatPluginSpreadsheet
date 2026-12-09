// OOXML writes a character XML cannot hold as `_xHHHH_` (ST_Xstring): this reads such a text back. Pure.

const HEX = 16;

/** `text` with each `_xHHHH_` read as the character it codes: `_x000a_` is a line break. */
export const decodedCharacters = (text: string): string =>
  text.replace(/_x([\da-fA-F]{4})_/g, (_, code: string) => String.fromCharCode(Number.parseInt(code, HEX)));
