// The settings a tool call gives, checked against the runtime's locales, applied to a workbook, and said in the reply.

import { DEFAULT_CSV_NUMBER_FORMAT, type CsvNumberFormat } from "./csvNumbers";
import { isKnownLocale, localeNumberFormat } from "./localeNumberMarks";
import { changedSettings, settingsChangeOf, withWorkbookSettings, workbookSettingsOf, type SettingsChange } from "./workbookSettings";
import { workbookSettingsNote } from "./workbookSettingsNote";
import type { SpreadsheetSheet } from "./types";

/** The change a call's `settings` asks for, or null for none; throws the sentence saying what is wrong. */
export const givenSettingsChange = (value: unknown): SettingsChange | null => settingsChangeOf(value, isKnownLocale);

/** The number format CSV files read with by default once `change` is applied to a new workbook. */
export function csvFormatOfChange(change: SettingsChange | null): CsvNumberFormat {
  const locale = change?.locale;
  return typeof locale === "string" ? localeNumberFormat(locale) : DEFAULT_CSV_NUMBER_FORMAT;
}

/** The workbook with `change` applied to its settings, and the reply's sentence about them; as it is, and "", for no change. */
export function withSettingsChange(sheets: SpreadsheetSheet[], change: SettingsChange | null): { sheets: SpreadsheetSheet[]; note: string } {
  if (change === null) return { sheets, note: "" };
  const settings = changedSettings(workbookSettingsOf(sheets, isKnownLocale), change);
  const format = settings.locale === undefined ? null : localeNumberFormat(settings.locale);
  return { sheets: withWorkbookSettings(sheets, settings), note: workbookSettingsNote(settings, format) };
}
