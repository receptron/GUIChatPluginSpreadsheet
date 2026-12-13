// A workbook's own reading settings, as Google Sheets keeps a locale per spreadsheet: `locale` (a BCP 47
// tag) and `dateOrder`. They are stored on the first sheet, since the saved file is a list of sheets;
// the workbook's are the first sheet's that has them. Pure: whether a tag is a known locale is injected.

import { prefersDayFirst } from "agentcalc/internal/date-locale";
import { isRecord } from "agentcalc/internal/guards";
import type { SpreadsheetSheet } from "./types";

type DateOrder = "DMY" | "MDY";
export const DATE_ORDERS: readonly DateOrder[] = ["DMY", "MDY"];

export interface WorkbookSettings {
  locale?: string;
  dateOrder?: DateOrder;
}

/** Whether a locale tag is one the runtime knows; injected so the rules stay pure. */
export type LocaleCheck = (tag: string) => boolean;

/** The settings a call gives, each field a value, null to remove it, or left out to keep it. */
export interface SettingsChange {
  locale?: string | null;
  dateOrder?: DateOrder | null;
}

const isDateOrder = (value: unknown): value is DateOrder => DATE_ORDERS.some((order) => order === value);

function localeChange(value: unknown, isLocale: LocaleCheck): string | null | undefined {
  if (value === undefined || value === null) return value;
  if (typeof value !== "string" || !isLocale(value)) throw new Error('settings.locale must be a locale tag such as "de-DE", "en-GB" or "ja-JP"');
  return value;
}

function dateOrderChange(value: unknown): DateOrder | null | undefined {
  if (value === undefined || value === null || isDateOrder(value)) return value;
  throw new Error('settings.dateOrder must be "DMY" (03/04/2025 is 3 April) or "MDY" (March 4)');
}

/** The change a call's `settings` asks for, or null when it gives none; throws the sentence saying what is wrong. */
export function settingsChangeOf(value: unknown, isLocale: LocaleCheck): SettingsChange | null {
  if (value === undefined) return null;
  if (!isRecord(value)) throw new Error('settings must be an object such as {"locale": "de-DE"} or {"dateOrder": "DMY"}');
  const [locale, dateOrder] = [localeChange(value["locale"], isLocale), dateOrderChange(value["dateOrder"])];
  return { ...(locale === undefined ? {} : { locale }), ...(dateOrder === undefined ? {} : { dateOrder }) };
}

/** Settings as stored, a field that cannot be read left out (a hand-edited file may hold anything). */
export function storedSettingsOf(value: unknown, isLocale: LocaleCheck): WorkbookSettings | null {
  if (!isRecord(value)) return null;
  const [locale, dateOrder] = [value["locale"], value["dateOrder"]];
  return {
    ...(typeof locale === "string" && isLocale(locale) ? { locale } : {}),
    ...(isDateOrder(dateOrder) ? { dateOrder } : {}),
  };
}

/** The workbook's settings: the first sheet's that has them, or none. */
export function workbookSettingsOf(sheets: readonly SpreadsheetSheet[], isLocale: LocaleCheck): WorkbookSettings {
  const holder = sheets.find((sheet) => isRecord(sheet.settings));
  return (holder && storedSettingsOf(holder.settings, isLocale)) ?? {};
}

/** `settings` with `change` applied: a field given replaces, null removes, left out keeps. */
export function changedSettings(settings: WorkbookSettings, change: SettingsChange): WorkbookSettings {
  const merged = { ...settings, ...change };
  return {
    ...(typeof merged.locale === "string" ? { locale: merged.locale } : {}),
    ...(isDateOrder(merged.dateOrder) ? { dateOrder: merged.dateOrder } : {}),
  };
}

const withoutSettings = (sheet: SpreadsheetSheet): SpreadsheetSheet => {
  const bare = { ...sheet };
  delete bare.settings;
  return bare;
};

/** The workbook with `settings` stored on its first sheet and on no other; none stored when they are empty. */
export function withWorkbookSettings(sheets: readonly SpreadsheetSheet[], settings: WorkbookSettings): SpreadsheetSheet[] {
  const bare = sheets.map(withoutSettings);
  const [first] = bare;
  if (first === undefined || Object.keys(settings).length === 0) return bare;
  return bare.with(0, { ...first, settings });
}

/** The settings as stored on the first sheet that holds any, whatever they hold; undefined when none does. */
const heldSettings = (sheets: readonly SpreadsheetSheet[]): unknown => sheets.find((sheet) => sheet.settings !== undefined)?.settings;

/** `sheets` after a tab change, with the settings `before` held moved onto the first sheet and off every other. */
export function withSettingsKeptFirst(before: readonly SpreadsheetSheet[], sheets: SpreadsheetSheet[]): SpreadsheetSheet[] {
  const held = heldSettings(before);
  const bare = sheets.map(withoutSettings);
  const [first] = bare;
  return held === undefined || first === undefined ? sheets : bare.with(0, { ...first, settings: held });
}

/** Whether dates read day first under `settings`: `dateOrder`, else the locale's order; null when neither says. */
export function settingsDayFirst(settings: WorkbookSettings): boolean | null {
  if (settings.dateOrder !== undefined) return settings.dateOrder === "DMY";
  return settings.locale === undefined ? null : prefersDayFirst(settings.locale);
}

const ENGLISH = /^en(?:[-_]|$)/i;

/** Whether formula date text reads month first as en-US Excel reads it: an MDY order, or with none an English
 *  locale that writes the month first. Other month-before-day locales (ja, zh, ko) write the year first. */
export function settingsMonthFirst(settings: WorkbookSettings): boolean {
  if (settings.dateOrder !== undefined) return settings.dateOrder === "MDY";
  return settings.locale !== undefined && ENGLISH.test(settings.locale) && !prefersDayFirst(settings.locale);
}
