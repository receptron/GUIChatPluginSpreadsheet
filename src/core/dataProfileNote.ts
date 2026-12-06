// The data profile as the reply writes it: a sentence per column, kept short whatever the workbook's
// size. Columns past a limit, and sheets past a length, are counted and named, never left out silently.

import { formatNumber } from "../engine/formatter";
import { generalNumberText } from "../engine/generalNumberText";
import { indexToColumn } from "../engine/parser";
import { ERROR_SAMPLES } from "./calculationErrors";
import { columnKind, type ColumnProfile } from "./columnProfile";
import type { DataProfile, ProfiledColumn, SheetProfile, UsedRange } from "./dataProfile";
import { cut, valueText } from "./explainText";

/** The profile stops adding sheets past this many characters; the first sheet is always written. */
export const PROFILE_CHAR_LIMIT = 4000;
/** A minimum, maximum or mean is written to this many significant digits. */
export const PROFILE_SIGNIFICANT_DIGITS = 6;
const ISO_DATE = "YYYY-MM-DD";

const shortNumber = (value: number): string => generalNumberText(Number(value.toPrecision(PROFILE_SIGNIFICANT_DIGITS)));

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

export function columnText({ col, header, profile }: ProfiledColumn): string {
  const name = header === null || header === "" ? indexToColumn(col) : `${indexToColumn(col)} "${cut(header)}"`;
  return `${name}: ${[kindText(profile), ...counts(profile), ...summaries(profile)].join(", ")}.`;
}

const moreColumnsText = (sheet: SheetProfile, range: UsedRange): string => {
  if (sheet.moreColumns === 0) return "";
  const first = range.right - sheet.moreColumns + 1;
  return ` ${plural(sheet.moreColumns, "more column")} (${indexToColumn(first)} to ${indexToColumn(range.right)}) not profiled.`;
};

export function sheetText(sheet: SheetProfile): string {
  const lead = `Sheet "${cut(sheet.name)}"`;
  if (sheet.range === null) return `${lead}: empty.`;
  const header = sheet.hasHeader ? `header row ${sheet.range.top + 1}, ` : "no header row, ";
  const problems = sheet.problems.length === 0 ? "" : ` Problems: ${sheet.problems.join("; ")}.`;
  const columns = sheet.columns.map(columnText).join(" ");
  return `${lead} (${rangeName(sheet.range)}): ${header}${plural(sheet.dataRows, "data row")}. ${columns}${moreColumnsText(sheet, sheet.range)}${problems}`;
}

/** The sheets' texts that fit in PROFILE_CHAR_LIMIT, the first always, and the names of those left out. */
function fitted(texts: { name: string; text: string }[]): { shown: string[]; leftOut: string[] } {
  const shown: string[] = [];
  const leftOut: string[] = [];
  texts.reduce((length, { name, text }) => {
    const fits = shown.length === 0 || length + text.length <= PROFILE_CHAR_LIMIT;
    (fits ? shown : leftOut).push(fits ? text : name);
    return fits ? length + text.length : length;
  }, 0);
  return { shown, leftOut };
}

const leftOutText = (leftOut: string[]): string => {
  if (leftOut.length === 0) return "";
  const named = leftOut.slice(0, ERROR_SAMPLES).map((name) => `"${cut(name)}"`);
  const more = leftOut.length > named.length ? `, and ${leftOut.length - named.length} more` : "";
  return ` ${plural(leftOut.length, "more sheet")} not profiled, to keep this reply short: ${named.join(", ")}${more}; name them in profile to see them.`;
};

const unknownText = (names: string[]): string =>
  names.length === 0
    ? ""
    : ` profile names no sheet of this workbook: ${names
        .slice(0, ERROR_SAMPLES)
        .map((name) => `"${cut(name)}"`)
        .join(", ")}.`;

/** The reply's data profile, or "" when no sheet was asked for. */
export function dataProfileNote(profile: DataProfile): string {
  const unknown = unknownText(profile.unknownSheets);
  if (profile.sheets.length === 0) return unknown;
  const { shown, leftOut } = fitted(profile.sheets.map((sheet) => ({ name: sheet.name, text: sheetText(sheet) })));
  return ` Data profile, from the calculated values: ${shown.join(" ")}${leftOutText(leftOut)}${unknown}`;
}
