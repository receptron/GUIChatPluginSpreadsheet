// Text written into an XML attribute of a part this plugin adds to the Excel download. Pure.

import { escapeHtml } from "./htmlText";

// XML 1.0 holds no control character but tab, line feed and carriage return, nor U+FFFE and U+FFFF;
// OOXML writes each as _xHHHH_. A literal `_x0001_` is left as it is, as SheetJS leaves it in a cell, so
// Excel reads a value written here back exactly as it reads the cell it matches.
const XML_CONTROLS_ALLOWED: ReadonlySet<number> = new Set([0x09, 0x0a, 0x0d]);
const FIRST_PRINTABLE = 0x20;
const NON_CHARACTERS: ReadonlySet<number> = new Set([0xfffe, 0xffff]);
const HEX_WIDTH = 4;
const HEX = 16;

const isOutsideXml = (code: number): boolean => (code < FIRST_PRINTABLE && !XML_CONTROLS_ALLOWED.has(code)) || NON_CHARACTERS.has(code);

// An attribute value reads a literal tab, line feed or carriage return as a space, so each is a character reference.
const ATTRIBUTE_WHITESPACE: ReadonlyMap<string, string> = new Map([
  ["\t", "&#9;"],
  ["\n", "&#10;"],
  ["\r", "&#13;"],
]);

const outsideXmlEscaped = (char: string): string => {
  const code = char.codePointAt(0) ?? 0;
  return isOutsideXml(code) ? `_x${code.toString(HEX).toUpperCase().padStart(HEX_WIDTH, "0")}_` : char;
};

/** `text` as an XML attribute value: markup escaped, characters XML cannot hold as OOXML's _xHHHH_, whitespace as character references. */
export const xmlText = (text: string): string =>
  [...escapeHtml([...text].map(outsideXmlEscaped).join(""))].map((char) => ATTRIBUTE_WHITESPACE.get(char) ?? char).join("");
