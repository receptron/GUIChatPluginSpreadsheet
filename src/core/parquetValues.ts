// One Parquet value, as hyparquet decodes it, as the cell a sheet holds (docs/import-export.md, Parquet): a number,
// TRUE/FALSE, or a text kept as written; a date, timestamp or time of day as its serial in a date or time format; an
// integer past what a double writes back, binary, or a list, struct or map as text; null, NaN or empty text blank.
// Pure.

import { exactTextValue } from "./csvCells";
import type { ParquetColumnKind } from "./parquetColumns";
import type { SpreadsheetCell, SpreadsheetCellValue } from "./types";

const EPOCH_MS = Date.UTC(1899, 11, 30);
/** 1900-03-01: from here on a serial is Excel's, which counts a 29 February 1900 that never was before it. */
const FIRST_SERIAL_MS = Date.UTC(1900, 2, 1);
const MS_PER_DAY = 86_400_000;
const DATE_FORMAT = "yyyy-mm-dd";
const TIMESTAMP_FORMAT = "yyyy-mm-dd h:mm:ss";
const TIME_FORMAT = "h:mm:ss";
const HEX_RADIX = 16;
const HEX_DIGITS_PER_BYTE = 2;
const YEAR_DIGITS = 4;
const MILLIS_DIGITS = 3;
const TWO_DIGITS = 2;

/** A text as the cell keeping it as written; empty text is blank. */
export const textCell = (text: string): SpreadsheetCell | null => {
  const value: SpreadsheetCellValue | null = exactTextValue(text);
  return value === null ? null : { v: value };
};

/** An integer as the number a double writes back as the same digits, else its digits, as a CSV code is kept. */
export function integerValue(value: bigint): number | string {
  const digits = value.toString();
  const number = Number(value);
  return String(number) === digits ? number : digits;
}

/** Bytes as lowercase hex text. */
export const hexText = (bytes: Uint8Array): string => Array.from(bytes, (byte) => byte.toString(HEX_RADIX).padStart(HEX_DIGITS_PER_BYTE, "0")).join("");

const pad = (value: number, digits: number = TWO_DIGITS): string => String(value).padStart(digits, "0");

/** A moment before serials begin, as ISO text: the date, and the time when it is a timestamp. */
function isoText(date: Date, withTime: boolean): string {
  const year = date.getUTCFullYear();
  const day = `${year < 0 ? "-" : ""}${pad(Math.abs(year), YEAR_DIGITS)}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
  if (!withTime) return day;
  const ms = date.getUTCMilliseconds();
  const fraction = ms === 0 ? "" : `.${pad(ms, MILLIS_DIGITS)}`;
  return `${day} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}${fraction}`;
}

/** A date or a timestamp (its UTC wall time) as its serial, or as ISO text before 1900-03-01. */
function momentCell(date: Date, withTime: boolean): SpreadsheetCell | null {
  const ms = date.getTime();
  if (Number.isNaN(ms)) return null;
  if (ms < FIRST_SERIAL_MS) return textCell(isoText(date, withTime));
  return { v: (ms - EPOCH_MS) / MS_PER_DAY, f: withTime ? TIMESTAMP_FORMAT : DATE_FORMAT };
}

function numberCell(value: number): SpreadsheetCell | null {
  if (Number.isNaN(value)) return null;
  if (!Number.isFinite(value)) return textCell(value > 0 ? "inf" : "-inf");
  return { v: value };
}

/** A list, struct or map's value in JSON text: an integer as `integerValue` gives it, bytes as hex. */
const jsonReplacer = (_key: string, value: unknown): unknown => {
  if (typeof value === "bigint") return integerValue(value);
  return value instanceof Uint8Array ? hexText(value) : value;
};

/** A list, struct or map as its JSON text: dates in ISO text, as JSON writes them; NaN and infinities as null. */
export const nestedJsonText = (value: object): string => JSON.stringify(value, jsonReplacer);

function scalarCell(value: unknown): SpreadsheetCell | null {
  if (typeof value === "boolean") return { v: value };
  if (typeof value === "number") return numberCell(value);
  if (typeof value === "bigint") {
    const integer = integerValue(value);
    return typeof integer === "number" ? { v: integer } : textCell(integer);
  }
  if (typeof value === "string") return textCell(value);
  if (value instanceof Uint8Array) return textCell(hexText(value));
  return typeof value === "object" && value !== null ? textCell(nestedJsonText(value)) : null;
}

/** The cell one value of a column makes. */
export function parquetCell(value: unknown, column: ParquetColumnKind): SpreadsheetCell | null {
  if (value === null || value === undefined) return null;
  if (column.kind === "time" && (typeof value === "number" || typeof value === "bigint")) return { v: Number(value) / column.unitsPerDay, f: TIME_FORMAT };
  // hyparquet makes a Date only from the converted type; a column with the DATE logical type alone gives its day count.
  if (column.kind === "date" && Number.isInteger(value)) return momentCell(new Date(Number(value) * MS_PER_DAY), false);
  if (value instanceof Date) return momentCell(value, column.kind !== "date");
  return scalarCell(value);
}
