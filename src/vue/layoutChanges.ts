// The sheet layout fields an edit changed (`columns`, `rows`, `freeze`; core/sheetLayout.ts), and writing them back one way or
// the other, for undo and redo of a layout edit such as a dragged column width. Pure.

import { protectionOf } from "../core/sheetProtection";
import type { SpreadsheetSheet } from "../core/types";
import type { ChangeSide } from "./cellChanges";

type LayoutField = "columns" | "rows" | "freeze";

const LAYOUT_FIELDS: readonly LayoutField[] = ["columns", "rows", "freeze"];

/** One layout field of one sheet an edit changed: its value before and after, undefined where the sheet had none. */
export interface LayoutChange {
  sheet: number;
  field: LayoutField;
  before: unknown;
  after: unknown;
}

// A field the sheet does not have is told apart from one set to null, so taking either back restores the other.
const ABSENT = "absent";
const textOf = (value: unknown): string => JSON.stringify(value) ?? ABSENT;

const withoutLayout = (sheet: SpreadsheetSheet): string => JSON.stringify({ ...sheet, columns: undefined, rows: undefined, freeze: undefined });

function sheetLayoutChanges(before: SpreadsheetSheet, after: SpreadsheetSheet, sheet: number): LayoutChange[] | null {
  if (withoutLayout(before) !== withoutLayout(after)) return null;
  return LAYOUT_FIELDS.filter((field) => textOf(before[field]) !== textOf(after[field])).map((field) => ({
    sheet,
    field,
    before: before[field],
    after: after[field],
  }));
}

/** The layout fields `after` changed from `before`; null when anything else changed (cells, names, sheets), which a layout
 *  step cannot take back. */
export function layoutChanges(before: readonly SpreadsheetSheet[], after: readonly SpreadsheetSheet[]): LayoutChange[] | null {
  if (before.length !== after.length) return null;
  const edits = before.map((sheet, index) => {
    const edited = after[index];
    return edited ? sheetLayoutChanges(sheet, edited, index) : null;
  });
  return edits.every((edit) => edit !== null) ? edits.flat() : null;
}

const otherSide = (side: ChangeSide): ChangeSide => (side === "before" ? "after" : "before");

/** Whether the change can be written over `sheets`: its sheet is there, not protected now, and still holds the other side. */
const holds = (sheets: readonly SpreadsheetSheet[], change: LayoutChange, side: ChangeSide): boolean => {
  const sheet = sheets[change.sheet];
  return sheet !== undefined && protectionOf(sheet) === null && textOf(sheet[change.field]) === textOf(change[otherSide(side)]);
};

// A field set to undefined is left out when the sheets are saved as JSON, as the sheet had none.
const FIELD_WRITERS: Readonly<Record<LayoutField, (sheet: SpreadsheetSheet, value: unknown) => SpreadsheetSheet>> = {
  columns: (sheet, columns) => ({ ...sheet, columns }),
  rows: (sheet, rows) => ({ ...sheet, rows }),
  freeze: (sheet, freeze) => ({ ...sheet, freeze }),
};

/** `sheets` with each changed field set to its `side`; null when a field no longer holds the other side or its sheet is
 *  protected now, so a step never writes over a change it did not make. */
export function withLayoutChanges(sheets: readonly SpreadsheetSheet[], changes: readonly LayoutChange[], side: ChangeSide): SpreadsheetSheet[] | null {
  if (!changes.every((change) => holds(sheets, change, side))) return null;
  return changes.reduce<SpreadsheetSheet[]>(
    (written, change) => written.map((sheet, index) => (index === change.sheet ? FIELD_WRITERS[change.field](sheet, change[side]) : sheet)),
    [...sheets],
  );
}
