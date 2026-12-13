// The data profile as the reply writes it: a sentence per column, kept short whatever the workbook's
// size. Columns past a limit, and sheets past a length, are counted and named, never left out silently.

import { formatNumber } from "agentcalc/internal/formatter";
import { compactNumberText } from "agentcalc/internal/generalNumberText";
import { indexToColumn } from "agentcalc/internal/parser";
import { ERROR_SAMPLES } from "./listedFew";
import { columnKind, type ColumnProfile } from "./columnProfile";
import type { DataProfile, ProfiledColumn, SheetProfile, UsedRange } from "./dataProfile";
import { cut, valueText } from "./explainText";
import { longestCutText } from "./cutText";
import { runningTotals } from "agentcalc/internal/runningTotals";

/** The profile stops adding sheets past this many characters; the first sheet is always written. */
export const PROFILE_CHAR_LIMIT = 4000;
/** A minimum, maximum or mean is written to this many significant digits. */
const PROFILE_SIGNIFICANT_DIGITS = 6;
const ISO_DATE = "YYYY-MM-DD";

const shortNumber = (value: number): string => compactNumberText(Number(value.toPrecision(PROFILE_SIGNIFICANT_DIGITS)));

const rangeName = (range: UsedRange): string => `${indexToColumn(range.left)}${range.top + 1}:${indexToColumn(range.right)}${range.bottom + 1}`;

const plural = (count: number, word: string): string => `${count} ${word}${count === 1 ? "" : "s"}`;

function kindText(profile: ColumnProfile): string {
  const kind = columnKind(profile.counts);
  if (kind !== "mixed") return kind;
  const { number, date, text, logical } = profile.counts;
  const parts = Object.entries({ number, date, text, logical }).filter(([, count]) => count > 0);
  return `mixed (${parts.map(([name, count]) => `${count} ${name}`).join(", ")})`;
}

/** Its summaries: numbers' range and mean, dates' range, and the first distinct texts. */
function summaries(profile: ColumnProfile): string[] {
  const { numbers, dates, texts } = profile;
  const numberText = numbers === null ? [] : [`min ${shortNumber(numbers.min)}, max ${shortNumber(numbers.max)}, mean ${shortNumber(numbers.mean)}`];
  const dateText = dates === null ? [] : [`dates ${formatNumber(dates.earliest, ISO_DATE)} to ${formatNumber(dates.latest, ISO_DATE)}`];
  const textText = texts.length === 0 ? [] : [`text such as ${texts.map(valueText).join(", ")}`];
  return [...numberText, ...dateText, ...textText];
}

/** Its counts: distinct values, formulas, blanks and errors, the ones there are none of left out. */
function counts(profile: ColumnProfile): string[] {
  const distinct = profile.distinct > 0 ? [`${profile.distinct} distinct`] : [];
  const formulas = profile.formulas > 0 ? [plural(profile.formulas, "formula")] : [];
  const blanks = profile.counts.blank > 0 ? [`${profile.counts.blank} blank`] : [];
  const errors = profile.counts.error > 0 ? [plural(profile.counts.error, "error")] : [];
  return [...distinct, ...formulas, ...blanks, ...errors];
}

function columnText({ col, header, profile }: ProfiledColumn): string {
  const name = header === null || header === "" ? indexToColumn(col) : `${indexToColumn(col)} "${cut(header)}"`;
  return `${name}: ${[kindText(profile), ...counts(profile), ...summaries(profile)].join(", ")}.`;
}

/** A few texts, each quoted as it is, and how many more there are. */
const fewQuoted = (quotes: string[]): string => {
  const named = quotes.slice(0, ERROR_SAMPLES).map((quote) => `"${quote}"`);
  return quotes.length > named.length ? `${named.join(", ")}, and ${quotes.length - named.length} more` : named.join(", ");
};

/** A few names quoted, and how many more there are. */
const namedFew = (names: string[]): string => fewQuoted(names.map(cut));

/** The sentence about columns not profiled: past PROFILE_COLUMNS, or past the length left. */
const moreColumnsText = (count: number, firstCol: number, lastCol: number): string =>
  count === 0 ? "" : ` ${plural(count, "more column")} (${indexToColumn(firstCol)} to ${indexToColumn(lastCol)}) not profiled, to keep this reply short.`;

const problemsText = (problems: string[]): string => {
  if (problems.length === 0) return "";
  const more = problems.length > ERROR_SAMPLES ? `, and ${problems.length - ERROR_SAMPLES} more` : "";
  return ` Problems: ${problems.slice(0, ERROR_SAMPLES).join("; ")}${more}.`;
};

const leadText = (sheet: SheetProfile, range: UsedRange): string => {
  const header = sheet.hasHeader ? `header row ${range.top + 1}, ` : "no header row, ";
  return `Sheet "${cut(sheet.name)}" (${rangeName(range)}): ${header}${plural(sheet.dataRows, "data row")}.`;
};

// The longest the sentence about columns not profiled can be: no count or column name is longer.
const LONGEST_MORE_COLUMNS = moreColumnsText(Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER).length;

/** How many of the columns' texts fit, in order, each after a space, within `room` characters. */
function fittingCount(texts: string[], room: number): number {
  const ends = runningTotals(texts.map((text) => 1 + text.length));
  const fitting = ends.findIndex((end) => end > room);
  return fitting < 0 ? texts.length : fitting;
}

/** A sheet's text within `room` characters, its columns cut where they no longer fit and counted;
 *  null when not even its lead, problems and a count of columns fit. */
function sheetText(sheet: SheetProfile, room = Infinity): string | null {
  if (sheet.range === null) {
    const empty = `Sheet "${cut(sheet.name)}": empty.`;
    return empty.length <= room ? empty : null;
  }
  const [lead, problems] = [leadText(sheet, sheet.range), problemsText(sheet.problems)];
  const fixed = lead.length + problems.length + LONGEST_MORE_COLUMNS;
  if (fixed > room) return null;
  const texts = sheet.columns.map(columnText);
  const shown = fittingCount(texts, room - fixed);
  const firstNotShown = sheet.columns[shown]?.col ?? sheet.range.right - sheet.moreColumns + 1;
  const more = moreColumnsText(texts.length - shown + sheet.moreColumns, firstNotShown, sheet.range.right);
  return `${lead}${texts
    .slice(0, shown)
    .map((text) => ` ${text}`)
    .join("")}${more}${problems}`;
}

/** The sheets' texts that fit within `room`, in order, and the names of the sheets left out. */
function fitted(sheets: SheetProfile[], room: number): { shown: string[]; leftOut: string[] } {
  const shown: string[] = [];
  sheets.every((sheet) => {
    const used = shown.reduce((total, text) => total + 1 + text.length, 0);
    const text = sheetText(sheet, room - used - 1);
    if (text !== null) shown.push(text);
    return text !== null;
  });
  return { shown, leftOut: sheets.slice(shown.length).map((sheet) => sheet.name) };
}

/** The sentence about sheets left out, from their names already cut. */
const leftOutText = (cutNames: string[]): string =>
  cutNames.length === 0
    ? ""
    : ` ${plural(cutNames.length, "more sheet")} not profiled, to keep this reply short: ${fewQuoted(cutNames)}; name them in profile to see them.`;

/** The longest the sentence about sheets left out can be, for a profile of `count` sheets. */
const longestLeftOut = (count: number): number => leftOutText(Array.from({ length: count }, () => longestCutText())).length;

const unknownText = (names: string[]): string => (names.length === 0 ? "" : ` profile names no sheet of this workbook: ${namedFew(names)}.`);

const PROFILE_LEAD = " Data profile, from the calculated values:";

/** The reply's data profile, or "" when no sheet was asked for. It stays within PROFILE_CHAR_LIMIT
 *  characters, cutting columns and sheets and naming what it cut. */
export function dataProfileNote(profile: DataProfile): string {
  const unknown = unknownText(profile.unknownSheets);
  if (profile.sheets.length === 0) return unknown;
  const room = PROFILE_CHAR_LIMIT - PROFILE_LEAD.length - longestLeftOut(profile.sheets.length) - unknown.length;
  const { shown, leftOut } = fitted(profile.sheets, room);
  return `${PROFILE_LEAD}${shown.map((text) => ` ${text}`).join("")}${leftOutText(leftOut.map(cut))}${unknown}`;
}
