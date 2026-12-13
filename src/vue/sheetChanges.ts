// What the cell and layout undo steps share: reading an edit's changes sheet by sheet, and which side of a change
// to write. Pure.

import type { SpreadsheetSheet } from "../core/types";

/** Which side of a change to write: `before` takes the edit back, `after` makes it again. */
export type ChangeSide = "before" | "after";

export const otherSide = (side: ChangeSide): ChangeSide => (side === "before" ? "after" : "before");

/** Each sheet's changes from `before` to `after` as `sheetChanges` reads them, in sheet order; null when the sheets
 *  differ in number or any sheet's changes are null. */
export function changesBySheet<Change>(
  before: readonly SpreadsheetSheet[],
  after: readonly SpreadsheetSheet[],
  sheetChanges: (before: SpreadsheetSheet, after: SpreadsheetSheet, sheet: number) => Change[] | null,
): Change[] | null {
  if (before.length !== after.length) return null;
  const edits = before.map((sheet, index) => {
    const edited = after[index];
    return edited ? sheetChanges(sheet, edited, index) : null;
  });
  return edits.every((edit) => edit !== null) ? edits.flat() : null;
}
