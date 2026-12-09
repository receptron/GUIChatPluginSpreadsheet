// Fill series, as Excel's fill handle extends a selection: the leading filled cells of a line are the
// seed, and the rest of the line continues it. Numbers follow their linear best fit (a single number
// counts on by 1); dates a whole number of months apart, on the same day, go on by months; any other
// seed is repeated, a formula's relative references moved. Each new cell takes the format and style of
// the seed cell it continues. Pure.

import type { StorableCell } from "../core/types";
import { addMonths, LAST_SERIAL } from "../engine/date-calendar";
import { dateSerialFromText } from "../engine/dateText";
import { isDateFormat } from "../engine/formatter";
import { civilFromSerial } from "../engine/serialCalendar";
import { copiedCell, isEmptyCell, storedValue, type CellWrite } from "./cellBlocks";
import type { CellCoord } from "./sheetHeadings";

// The digits Excel keeps for a number, so float noise past them (0.30000000000000004) is not written.
const SIGNIFICANT_DIGITS = 15;
const MONTHS_PER_YEAR = 12;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const TWO_DIGITS = 2;
const YEAR_DIGITS = 4;

// Rounding the largest numbers up to 15 digits would pass the largest number; those keep every digit.
const kept = (value: number): number => {
  const rounded = Number(value.toPrecision(SIGNIFICANT_DIGITS));
  return Number.isFinite(rounded) ? rounded : value;
};

/** The values up to the first one `keeps` refuses. */
function takenWhile<T>(values: readonly T[], keeps: (value: T) => boolean): T[] {
  const end = values.findIndex((value) => !keeps(value));
  return end < 0 ? [...values] : values.slice(0, end);
}

/** `count` values continuing `seed` along its least-squares line, positions counted 0, 1, 2, …; one value steps by 1.
 *  The mean is summed in parts, so numbers near the largest do not overflow; the line stops where it leaves the numbers. */
export function linearContinuation(seed: readonly number[], count: number): number[] {
  const n = seed.length;
  const meanX = (n - 1) / 2;
  const meanY = seed.reduce((sum, value) => sum + value / n, 0);
  const spread = seed.reduce((sum, _, x) => sum + (x - meanX) ** 2, 0);
  const slope = n === 1 ? 1 : seed.reduce((sum, value, x) => sum + (x - meanX) * (value - meanY), 0) / spread;
  const line = Array.from({ length: count }, (_, index) => kept(meanY + slope * (n + index - meanX)));
  return takenWhile(line, Number.isFinite);
}

const monthIndex = (serial: number): number => {
  const { year, month } = civilFromSerial(serial);
  return year * MONTHS_PER_YEAR + month;
};

const timeOfDay = (serial: number): number => serial - Math.floor(serial);
const onCalendarDay = (serial: number): boolean => Number.isFinite(serial) && serial >= 1 && Math.floor(serial) <= LAST_SERIAL;

/** The months between consecutive dates when every one is on the same day of the month at the same time of day, the
 *  same non-zero number of months on from the last; null otherwise, or for fewer than two dates. */
export function monthStep(serials: readonly number[]): number | null {
  const [first, second] = serials;
  if (first === undefined || second === undefined || !serials.every(onCalendarDay)) return null;
  if (!serials.every((serial) => timeOfDay(serial) === timeOfDay(first))) return null;
  const day = civilFromSerial(first).day;
  const step = monthIndex(second) - monthIndex(first);
  const even = serials.every((serial, index) => civilFromSerial(serial).day === day && monthIndex(serial) - monthIndex(first) === step * index);
  return step !== 0 && even ? step : null;
}

/** `count` dates going on from the seed by `step` months, each counted from the first at its time of day; cut short
 *  where a date leaves Excel's calendar. */
function monthContinuation(seed: readonly number[], step: number, count: number): number[] {
  const first = seed[0] ?? 0;
  const days = Array.from({ length: count }, (_, index) => addMonths(Math.floor(first), step * (seed.length + index)));
  const onCalendar = takenWhile(days, (day) => typeof day === "number").filter((day): day is number => typeof day === "number");
  return onCalendar.map((day) => day + timeOfDay(first));
}

const padded = (value: number, digits: number): string => String(value).padStart(digits, "0");

/** A day's serial as ISO text (`2025-01-31`). */
const isoText = (serial: number): string => {
  const { year, month, day } = civilFromSerial(serial);
  return `${padded(year, YEAR_DIGITS)}-${padded(month, TWO_DIGITS)}-${padded(day, TWO_DIGITS)}`;
};

const withValue = (template: StorableCell | undefined, value: number | string): StorableCell =>
  typeof template === "object" && template !== null ? { ...template, v: value } : value;

const formatOf = (cell: StorableCell | undefined): string => (typeof cell === "object" && cell !== null && typeof cell.f === "string" ? cell.f : "");

/** A seed that counts on: its values as numbers, whether they are dates, and how a value is written back. */
interface CountingSeed {
  values: number[];
  dates: boolean;
  written: (value: number) => number | string;
}

/** The seed as numbers, or as ISO date text read as days; null for any other seed. */
function countingSeed(seed: readonly (StorableCell | undefined)[]): CountingSeed | null {
  const values = seed.map(storedValue);
  if (values.every((value): value is number => typeof value === "number" && Number.isFinite(value))) {
    return { values, dates: seed.every((cell) => isDateFormat(formatOf(cell))), written: (value) => value };
  }
  if (!values.every((value): value is string => typeof value === "string" && ISO_DATE.test(value))) return null;
  const serials = values.map((text) => dateSerialFromText(text));
  if (!serials.every((serial): serial is number => serial !== null)) return null;
  return { values: serials, dates: true, written: (serial) => isoText(Math.round(serial)) };
}

// A time of day on Excel's last date is still on the calendar, so the end is checked unrounded.
const inCalendar = (serial: number): boolean => Math.round(serial) >= 1 && serial < LAST_SERIAL + 1;

/** The values continuing a counting seed, dates kept to Excel's calendar; whole days go on in whole days. */
function continuedValues(seed: CountingSeed, count: number): number[] {
  const step = seed.dates ? monthStep(seed.values) : null;
  if (step !== null) return monthContinuation(seed.values, step, count);
  const line = linearContinuation(seed.values, count);
  if (!seed.dates) return line;
  return takenWhile(seed.values.every(Number.isInteger) ? line.map(Math.round) : line, inCalendar);
}

/** The cells continuing `seed` into `count` more, or null when the seed does not count on (it is then repeated). */
export function seriesCells(seed: readonly (StorableCell | undefined)[], count: number): StorableCell[] | null {
  const counting = countingSeed(seed);
  if (!counting) return null;
  return continuedValues(counting, count).map((value, index) => withValue(seed[index % seed.length], counting.written(value)));
}

/** The writes continuing the line's leading filled cells into the rest of it; none when it has no seed or no room. */
export function seriesWrites(data: readonly (readonly StorableCell[])[], line: readonly CellCoord[]): CellWrite[] {
  const cells = line.map(({ row, col }) => data[row]?.[col]);
  const firstEmpty = cells.findIndex(isEmptyCell);
  const seedLength = firstEmpty < 0 ? cells.length : firstEmpty;
  if (seedLength === 0 || seedLength === cells.length) return [];
  const targets = line.slice(seedLength);
  const seed = cells.slice(0, seedLength);
  const counted = seriesCells(seed, targets.length);
  if (counted) return targets.slice(0, counted.length).map(({ row, col }, index) => ({ row, col, cell: counted[index] ?? null }));
  return targets.map(({ row, col }, index) => {
    const source = line[index % seedLength] ?? { row, col };
    return { row, col, cell: copiedCell(seed[index % seedLength], { rows: row - source.row, cols: col - source.col }) };
  });
}
