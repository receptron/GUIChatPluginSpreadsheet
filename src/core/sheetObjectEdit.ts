// The setSheet edit: a saved sheet's objects (names, tables, conditional formats, validations, notes,
// layout, merges, protection, pivots, filter views) changed as a Google Sheets batchUpdate changes them.
// A field given replaces the saved one whole, null removes it, and a field left out is kept. The value is
// stored as given, so the sheet equals one created whole with it, and a create's notes report what in it
// cannot be read. Pure.

import { isSheet } from "./sheetGuards";
import { cutText } from "./cutText";
import type { SpreadsheetSheet } from "./types";

/** The sheet fields setSheet changes, in the order the tool definition gives a sheet's. */
export const SHEET_OBJECT_FIELDS = [
  "conditionalFormats",
  "filterViews",
  "activeFilterView",
  "slicers",
  "notes",
  "validations",
  "columns",
  "rows",
  "freeze",
  "protection",
  "merges",
  "names",
  "tables",
  "pivots",
] as const;

export type SheetObjectField = (typeof SHEET_OBJECT_FIELDS)[number];

/** Each field a setSheet gives: its new value, or null to remove it. */
export type SheetObjectChange = Partial<Record<SheetObjectField, unknown>>;

export const isSheetObjectField = (key: string): key is SheetObjectField => SHEET_OBJECT_FIELDS.some((field) => field === key);

/** The change an edit entry gives, the fields it names in the order written; a problem when it names none. */
export function sheetObjectChangeOf(entry: Record<string, unknown>): SheetObjectChange | string {
  const given = Object.keys(entry).filter(isSheetObjectField);
  if (given.length === 0) return `it changes none of the sheet's ${SHEET_OBJECT_FIELDS.join(", ")} (give one, or null to remove it)`;
  return Object.fromEntries(given.map((field) => [field, entry[field]]));
}

/** `sheet` with `change` applied: a field given replaces, null removes, left out keeps. */
export function withSheetObjects(sheet: SpreadsheetSheet, change: SheetObjectChange): SpreadsheetSheet {
  const kept = Object.entries(sheet).filter(([field]) => !Object.hasOwn(change, field));
  const given = Object.entries(change).filter(([, value]) => value !== null);
  const changed: Record<string, unknown> = Object.fromEntries([...kept, ...given]);
  return isSheet(changed) ? changed : sheet;
}

/** The reply's phrase: `set names and tables on sheet "Data"`, `removed notes from sheet "Data"`, or both. */
export function sheetObjectChangePhrase(sheetName: string, change: SheetObjectChange): string {
  const entries = Object.entries(change);
  const set = entries.flatMap(([field, value]) => (value === null ? [] : [field]));
  const removed = entries.flatMap(([field, value]) => (value === null ? [field] : []));
  const sheet = `sheet "${cutText(sheetName)}"`;
  const parts = [
    ...(set.length > 0 ? [`set ${set.join(", ")} on ${sheet}`] : []),
    ...(removed.length > 0 ? [`removed ${removed.join(", ")} from ${sheet}`] : []),
  ];
  return parts.join("; ");
}
