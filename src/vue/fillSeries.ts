// Fill series, as Excel's fill handle extends a selection: the leading filled cells of a line are the
// seed, and the rest of the line continues it. Numbers follow their linear best fit (a single number
// counts on by 1); dates a whole number of months apart, on the same day, go on by months; a date written
// as text goes on the same way, written in its own form; other text goes by the text rules (textSeries.ts);
// what is left is repeated, a formula's relative references moved. Each new cell takes the format and style of
// the seed cell it continues. Pure.

import type { StorableCell } from "../core/types";
import { addMonths, LAST_SERIAL } from "agentcalc/internal/date-calendar";
import { dateSerialFromText } from "agentcalc/internal/dateText";
import { isDateFormat } from "agentcalc/internal/formatter";
import { civilFromSerial } from "agentcalc/internal/serialCalendar";
import { copiedCell, isEmptyCell, storedValue, withValue, type CellWrite } from "./cellBlocks";
import { dateTextForms, writtenDate, type DateTextForm } from "./dateTextForm";
import { linearContinuation, takenWhile } from "./seriesLine";
import type { CellCoord } from "./sheetHeadings";
import { textSeriesCells } from "./textSeries";

const MONTHS_PER_YEAR = 12;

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

const formatOf = (cell: StorableCell | undefined): string => (typeof cell === "object" && cell !== null && typeof cell.f === "string" ? cell.f : "");

/** A seed that counts on: its values as numbers, whether they are dates, and whether they go on by months alone. */
interface CountingSeed {
  values: number[];
  dates: boolean;
  byMonth: boolean;
}

// A time of day on Excel's last date is still on the calendar, so the end is checked unrounded.
const inCalendar = (serial: number): boolean => Math.round(serial) >= 1 && serial < LAST_SERIAL + 1;

/** The values continuing a counting seed, dates kept to Excel's calendar; whole days go on in whole days, and a
 *  single month written without a day goes on by one month. */
function continuedValues(seed: CountingSeed, count: number): number[] {
  const step = seed.dates ? (monthStep(seed.values) ?? (seed.byMonth && seed.values.length === 1 ? 1 : null)) : null;
  if (step !== null) return monthContinuation(seed.values, step, count);
  const line = linearContinuation(seed.values, count);
  if (!seed.dates) return line;
  return takenWhile(seed.values.every(Number.isInteger) ? line.map(Math.round) : line, inCalendar);
}

const isFiniteNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

/** Numbers going on, written as numbers; null when a seed cell is not a number. */
function numberValues(seed: readonly (StorableCell | undefined)[], count: number): (number | string)[] | null {
  const values = seed.map(storedValue);
  if (!values.every(isFiniteNumber)) return null;
  return continuedValues({ values, dates: seed.every((cell) => isDateFormat(formatOf(cell))), byMonth: false }, count);
}

/** The texts a date form writes for the continued dates, or null when one would not read back as its date. */
function formTexts(form: DateTextForm, serials: number[], count: number, dayFirst: boolean): string[] | null {
  const byMonth = !form.some((run) => run.role === "day");
  const days = continuedValues({ values: serials, dates: true, byMonth }, count);
  const texts = days.map((day) => writtenDate(form, day));
  return texts.every((text, index) => dateSerialFromText(text, dayFirst) === Math.floor(days[index] ?? Number.NaN)) ? texts : null;
}

/** Dates written as text going on in the seed's own form; null when a seed cell is not one, or no form writes on. */
function dateTextValues(seed: readonly (StorableCell | undefined)[], count: number, dayFirst: boolean): string[] | null {
  const texts = seed.map(storedValue);
  if (!texts.every((text): text is string => typeof text === "string" && !text.startsWith("="))) return null;
  const serials = texts.map((text) => dateSerialFromText(text, dayFirst));
  if (!serials.every(isFiniteNumber)) return null;
  const written = dateTextForms(texts, serials).map((form) => formTexts(form, serials, count, dayFirst));
  return written.find((each): each is string[] => each !== null) ?? null;
}

/** The cells continuing `seed` into `count` more as numbers, dates or date text, or null when the seed is not one of
 *  those (it then goes to the text rules, or is repeated). */
export function seriesCells(seed: readonly (StorableCell | undefined)[], count: number, dayFirst = false): StorableCell[] | null {
  const values = numberValues(seed, count) ?? dateTextValues(seed, count, dayFirst);
  return values === null ? null : values.map((value, index) => withValue(seed[index % seed.length], value));
}

/** The writes continuing the line's leading filled cells into the rest of it; none when it has no seed or no room.
 *  `dayFirst` is how the card reads a date written as text (`1/2/2025` as 1 February). */
export function seriesWrites(data: readonly (readonly StorableCell[])[], line: readonly CellCoord[], dayFirst = false): CellWrite[] {
  const cells = line.map(({ row, col }) => data[row]?.[col]);
  const firstEmpty = cells.findIndex(isEmptyCell);
  const seedLength = firstEmpty < 0 ? cells.length : firstEmpty;
  if (seedLength === 0 || seedLength === cells.length) return [];
  const targets = line.slice(seedLength);
  const seed = cells.slice(0, seedLength);
  const counted = seriesCells(seed, targets.length, dayFirst);
  if (counted) return targets.slice(0, counted.length).map(({ row, col }, index) => ({ row, col, cell: counted[index] ?? null }));
  const texts = textSeriesCells(seed, targets.length, dayFirst);
  return targets.map(({ row, col }, index) => {
    const source = line[index % seedLength] ?? { row, col };
    return { row, col, cell: texts?.[index] ?? copiedCell(seed[index % seedLength], { rows: row - source.row, cols: col - source.col }) };
  });
}
