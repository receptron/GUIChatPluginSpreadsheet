// An Excel number format code as an OpenDocument data style (`<number:number-style>` and its kin), for the codes ODS
// holds in a form that reads back as the same code: General, fixed and grouped decimals, percentages, scientific
// notation, text, and dates and times. Any other code (several sections, a colour, a condition, a fraction, a fill,
// elapsed time, a locale) has no style here, and its cell shows in General. Pure.

import { xmlText } from "./odsXml";

/** What a cell holding a number in this style is in the file: its `office:value-type`. */
export type OdsValueType = "float" | "percentage" | "date" | "time";

export interface OdsNumberStyle {
  /** The style's elements, inside its element; the caller names it. */
  element: "number:number-style" | "number:percentage-style" | "number:date-style" | "number:time-style" | "number:text-style";
  body: string;
  valueType: OdsValueType;
}

type Token = { kind: "literal"; text: string } | { kind: "code"; text: string };

// A quoted literal, an escaped character, AM/PM, a run of one date letter, a run of digits and separators, an exponent, any other character.
const TOKEN = /"[^"]*"|\\[\s\S]|AM\/PM|y+|m+|d+|h+|s+|[0#,.]+|E\+0+|[\s\S]/giy;
// Characters Excel shows as they are, unquoted.
const PLAIN_LITERALS = new Set([..."$-+():^'{}<>=!&~ /"]);
const NUMBER = /^(0+|#,##0)(?:\.(0+))?$/;
const SCIENTIFIC_MANTISSA = /^0\.(0+)$/;

function tokensOf(code: string): Token[] | null {
  const tokens = code.match(TOKEN) ?? [];
  const read = tokens.map((token): Token | null => {
    if (token.startsWith('"')) return { kind: "literal", text: token.slice(1, -1) };
    if (token.startsWith("\\")) return { kind: "literal", text: token.slice(1) };
    if (PLAIN_LITERALS.has(token)) return { kind: "literal", text: token };
    return /^(?:AM\/PM|[ymdhs]+|[0#,.]+|E\+0+|%|@)$/i.test(token) ? { kind: "code", text: token } : null;
  });
  return read.every((token): token is Token => token !== null) ? read : null;
}

const literal = (text: string): string => `<number:text>${xmlText(text)}</number:text>`;
const styled = (name: string, long: boolean): string => `<number:${name}${long ? ` number:style="long"` : ` number:style="short"`}/>`;

/** The number element for `digits` (`#,##0.00`), or null for a form that would not read back as itself. */
function numberElement(digits: string): string | null {
  const match = NUMBER.exec(digits);
  if (match === null) return null;
  const [, integer = "", decimals = ""] = match;
  const grouping = integer === "#,##0";
  const places = decimals.length;
  const integerDigits = grouping ? 1 : integer.length;
  return `<number:number number:decimal-places="${places}" number:min-decimal-places="${places}" number:min-integer-digits="${integerDigits}"${grouping ? ' number:grouping="true"' : ""}/>`;
}

function scientificElement(mantissa: string, exponent: string): string | null {
  const decimals = SCIENTIFIC_MANTISSA.exec(mantissa)?.[1];
  if (decimals === undefined) return null;
  const places = decimals.length;
  return `<number:scientific-number number:decimal-places="${places}" number:min-decimal-places="${places}" number:min-integer-digits="1" number:min-exponent-digits="${exponent.length - 2}" number:forced-exponent-sign="true"/>`;
}

/** A number, percentage or scientific style: literals around one run of digits. */
function numericStyle(tokens: readonly Token[]): OdsNumberStyle | null {
  const codes = tokens.filter((token) => token.kind === "code").map((token) => token.text);
  const [digits = "", second, third] = codes;
  const exponent = second !== undefined && /^E\+/i.test(second) ? second : null;
  const percent = second === "%" && third === undefined;
  if ((second !== undefined && exponent === null && !percent) || (exponent !== null && third !== undefined)) return null;
  const main = exponent === null ? numberElement(digits) : scientificElement(digits, exponent);
  if (main === null) return null;
  const body = tokens
    .map((token) => (token.kind === "literal" ? literal(token.text) : token.text === digits ? main : token.text === "%" ? literal("%") : ""))
    .join("");
  if (percent) return { element: "number:percentage-style", body, valueType: "percentage" };
  return { element: "number:number-style", body, valueType: "float" };
}

const TIME_LETTERS = /^(?:h+|s+|AM\/PM)$/i;
const DATE_LETTERS = /^(?:y+|d+)$/i;

/** Whether the `m` run at `index` counts minutes: right after an hour, or right before a second (literals between). */
function isMinutes(codes: readonly string[], index: number): boolean {
  const before = codes[index - 1];
  const after = codes[index + 1];
  return (before !== undefined && /^h/i.test(before)) || (after !== undefined && /^s/i.test(after));
}

/** One date or time letter run as its element, or null for one ODS has no element for. */
function dateElement(code: string, minutes: boolean): string | null {
  const letter = code.toLowerCase().charAt(0);
  const length = code.length;
  if (code.toUpperCase() === "AM/PM") return "<number:am-pm/>";
  if (letter === "y") return length === 2 || length === 4 ? styled("year", length === 4) : null;
  if (letter === "d") return length <= 2 ? styled("day", length === 2) : length <= 4 ? styled("day-of-week", length === 4) : null;
  if (letter === "h") return length <= 2 ? styled("hours", length === 2) : null;
  if (letter === "s") return length <= 2 ? styled("seconds", length === 2) : null;
  if (minutes) return length <= 2 ? styled("minutes", length === 2) : null;
  if (length <= 2) return styled("month", length === 2);
  return length <= 4 ? `<number:month number:textual="true" number:style="${length === 4 ? "long" : "short"}"/>` : null;
}

/** A date or time style: date and time letters with literals between them; a `.` or `,` between them is a literal. */
function dateStyle(written: readonly Token[]): OdsNumberStyle | null {
  const tokens = written.map((token): Token => (token.kind === "code" && /^[.,]+$/.test(token.text) ? { kind: "literal", text: token.text } : token));
  const codes = tokens.filter((token) => token.kind === "code").map((token) => token.text);
  const parts = tokens.map((token, index) => {
    if (token.kind === "literal") return literal(token.text);
    const codeIndex = tokens.slice(0, index).filter((before) => before.kind === "code").length;
    return /^[ymdhs]+$|^AM\/PM$/i.test(token.text) ? dateElement(token.text, /^m+$/i.test(token.text) && isMinutes(codes, codeIndex)) : null;
  });
  if (!parts.every((part): part is string => part !== null)) return null;
  const isTime = codes.every((code, index) => TIME_LETTERS.test(code) || (/^m+$/i.test(code) && isMinutes(codes, index)));
  const body = parts.join("");
  return isTime ? { element: "number:time-style", body, valueType: "time" } : { element: "number:date-style", body, valueType: "date" };
}

/** A text style: `@` with literals around it. */
function textStyle(tokens: readonly Token[]): OdsNumberStyle | null {
  if (tokens.filter((token) => token.kind === "code").length !== 1) return null;
  const body = tokens.map((token) => (token.kind === "literal" ? literal(token.text) : "<number:text-content/>")).join("");
  return { element: "number:text-style", body, valueType: "float" };
}

const isDateCode = (token: Token): boolean => token.kind === "code" && (DATE_LETTERS.test(token.text) || /^[mhs]+$|^AM\/PM$/i.test(token.text));

/** The data style showing numbers as `code` does, or null when ODS has none here (General among them). */
export function odsNumberStyle(code: string): OdsNumberStyle | null {
  if (code === "" || code.toUpperCase() === "GENERAL") return null;
  const tokens = tokensOf(code);
  if (tokens === null || !tokens.some((token) => token.kind === "code")) return null;
  if (tokens.some((token) => token.kind === "code" && token.text === "@")) return textStyle(tokens);
  return tokens.some(isDateCode) ? dateStyle(tokens) : numericStyle(tokens);
}
