// Whether an undo or redo step would write a cell its sheet now locks: the sheet was protected after the
// edit was made. Excel clears its undo list when a sheet is protected; the card drops the history then. Pure.

import { mayEditCell } from "../core/editableCell";
import { protectionOf } from "../core/sheetProtection";
import type { SpreadsheetSheet } from "../core/types";
import type { CellChange } from "./cellChanges";

/** Whether any of `changes` lands on a cell locked on its sheet of `sheets`. */
export const touchesLockedCell = (sheets: readonly SpreadsheetSheet[], changes: readonly CellChange[]): boolean =>
  changes.some(({ sheet, row, col }) => !mayEditCell(protectionOf(sheets[sheet]), row, col));
