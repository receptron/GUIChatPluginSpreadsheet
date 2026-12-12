// A table as the JSON text pandas `DataFrame.to_json(orient="records")` writes, or with `lines=True` JSON Lines, at its
// defaults: numbers at `double_precision` 10 by ujson's rules, text escaped with `force_ascii` and `\/`, a missing
// value null. A whole number within JavaScript's safe integers is written as pandas writes an integer. Pure.

/** A cell's value as the export writes it; a date is given as its milliseconds since 1970. */
export type JsonExportValue = number | string | boolean | null;

export interface JsonExportTable {
  keys: readonly string[];
  rows: readonly (readonly JsonExportValue[])[];
}

const DOUBLE_PRECISION = 10;
const PRECISION_SCALE = 10 ** DOUBLE_PRECISION;
/** ujson's bounds of its fixed-point form: `1e16 - 1` is 1e16 as a double, and below 1e-15 it switches too. */
const FIXED_POINT_MAX = 1e16 - 1;
const FIXED_POINT_MIN = 1e-15;
const HALF = 0.5;
const SIGNIFICANT_DIGITS = DOUBLE_PRECISION;
const HEX_DIGITS = 4;
const HEX = 16;

/** ujson's fixed-point digits of `magnitude`: its fraction rounded to `DOUBLE_PRECISION` places in double arithmetic,
 *  a half rounding up when the digits before it are odd or zero, trailing zeros dropped, ".0" when none is left. */
function fixedPoint(magnitude: number): string {
  const whole = Math.trunc(magnitude);
  const scaled = (magnitude - whole) * PRECISION_SCALE;
  const truncated = Math.trunc(scaled);
  const rest = scaled - truncated;
  const roundsUp = rest > HALF || (rest === HALF && (truncated === 0 || truncated % 2 === 1));
  const fraction = truncated + (roundsUp ? 1 : 0);
  const [wholePart, fractionPart] = fraction >= PRECISION_SCALE ? [whole + 1, 0] : [whole, fraction];
  if (fractionPart === 0) return `${wholePart}.0`;
  return `${wholePart}.${String(fractionPart).padStart(DOUBLE_PRECISION, "0").replace(/0+$/, "")}`;
}

/** `digits` rounded to `SIGNIFICANT_DIGITS` digits, a tie to even as C's printf rounds it, with the power of ten moved. */
function roundedDigits(digits: string): { mantissa: string; exponent: number } {
  const [head, rest] = [digits.slice(0, SIGNIFICANT_DIGITS), digits.slice(SIGNIFICANT_DIGITS)];
  const tail = rest.slice(1).replace(/0/g, "");
  const tie = rest.startsWith("5") && tail === "";
  const first = rest[0] ?? "0";
  const roundsUp = first > "5" || (first === "5" && !tie) || (tie && Number(head.at(-1)) % 2 === 1);
  const rounded = roundsUp ? String(BigInt(head) + 1n) : head;
  return { mantissa: rounded.slice(0, SIGNIFICANT_DIGITS), exponent: digits.length - 1 + (rounded.length > head.length ? 1 : 0) };
}

/** `%.10g` of a positive `magnitude` past ujson's fixed-point bounds, so always in exponent form. A large one is a whole
 *  number, rounded exactly; a tiny one is never a decimal tie, so JavaScript's rounding agrees with C's. */
function exponentForm(magnitude: number): string {
  if (magnitude < 1) return magnitude.toExponential(SIGNIFICANT_DIGITS - 1).replace(/\.?0+e/, "e");
  const { mantissa, exponent } = roundedDigits(BigInt(magnitude).toString());
  const shown = `${mantissa[0]}.${mantissa.slice(1)}`.replace(/\.?0+$/, "");
  return `${shown}e+${exponent}`;
}

/** A number as `to_json` writes it; null for one that is not finite, as pandas writes NaN and infinity. */
export function jsonNumber(value: number): string {
  if (!Number.isFinite(value)) return "null";
  if (Number.isSafeInteger(value)) return String(value);
  const magnitude = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (magnitude > FIXED_POINT_MAX || magnitude < FIXED_POINT_MIN) return sign + exponentForm(magnitude);
  return sign + fixedPoint(magnitude);
}

const NAMED_ESCAPES: Readonly<Record<string, string>> = {
  '"': '\\"',
  "\\": "\\\\",
  "/": "\\/",
  "\b": "\\b",
  "\f": "\\f",
  "\n": "\\n",
  "\r": "\\r",
  "\t": "\\t",
};
/** Quotes, backslashes and slashes, and each UTF-16 unit outside printable ASCII and DEL (which pandas writes as it is). */
const ESCAPED = /[^\x20-\x7f]|["\\/]/g;

/** Text as a JSON string with `force_ascii`: each UTF-16 unit past ASCII, and each control character, as `\uxxxx`. */
export const jsonString = (text: string): string =>
  `"${text.replace(ESCAPED, (character) => NAMED_ESCAPES[character] ?? `\\u${character.charCodeAt(0).toString(HEX).padStart(HEX_DIGITS, "0")}`)}"`;

function jsonValue(value: JsonExportValue): string {
  if (value === null) return "null";
  if (typeof value === "boolean") return value ? "true" : "false";
  return typeof value === "number" ? jsonNumber(value) : jsonString(value);
}

const recordText = (keys: readonly string[], row: readonly JsonExportValue[]): string =>
  `{${keys.map((key, index) => `${jsonString(key)}:${jsonValue(row[index] ?? null)}`).join(",")}}`;

/** `table` as `to_json(orient="records")`, or with `lines` as JSON Lines, each record ended by a line feed. */
export function jsonRecordsText(table: JsonExportTable, lines: boolean): string {
  const records = table.rows.map((row) => recordText(table.keys, row));
  if (!lines) return `[${records.join(",")}]`;
  return records.length === 0 ? "\n" : records.map((record) => `${record}\n`).join("");
}
