// Whether rows or columns may be inserted into or deleted from a protected sheet, as Excel decides it: a
// protected sheet refuses them unless its protection allows the action, and even then a delete is refused
// while a deleted cell is locked. Cells past the sheet's grid hold nothing, so only the grid is checked. Pure.

import type { SheetAxisChange } from "agentcalc/internal/referenceShift";
import { mayEditCell } from "./editableCell";
import { allowedActionsOf, protectionOf, type ProtectedAction, type SheetProtection } from "./sheetProtection";
import type { SpreadsheetSheet } from "./types";

const ACTIONS: Readonly<Record<SheetAxisChange["kind"], Readonly<Record<SheetAxisChange["axis"], ProtectedAction>>>> = {
  insert: { row: "insertRows", column: "insertColumns" },
  delete: { row: "deleteRows", column: "deleteColumns" },
};

const widestRow = (data: SpreadsheetSheet["data"]): number => data.reduce((widest, row) => Math.max(widest, Array.isArray(row) ? row.length : 0), 0);

/** The 0-based indexes from `from` below `end` (and below `limit`). */
const indexesBetween = (from: number, end: number, limit: number): number[] =>
  Array.from({ length: Math.max(0, Math.min(end, limit) - from) }, (_, offset) => from + offset);

/** Whether a deleted cell inside the sheet's grid is locked. */
function deletesLockedCell(sheet: SpreadsheetSheet, protection: SheetProtection, change: SheetAxisChange): boolean {
  const [rows, cols] = [sheet.data.length, widestRow(sheet.data)];
  const block = indexesBetween(change.at - 1, change.at - 1 + change.count, change.axis === "row" ? rows : cols);
  const across = indexesBetween(0, change.axis === "row" ? cols : rows, Number.POSITIVE_INFINITY);
  return block.some((index) =>
    across.some((other) => (change.axis === "row" ? !mayEditCell(protection, index, other) : !mayEditCell(protection, other, index))),
  );
}

/** Why `change` may not be made on `sheet` (the sheet it changes) because of its protection; null when it may. */
export function axisChangeRefusal(sheet: SpreadsheetSheet, change: SheetAxisChange): string | null {
  const protection = protectionOf(sheet);
  if (protection === null) return null;
  const action = ACTIONS[change.kind][change.axis];
  const word = change.axis === "row" ? "rows" : "columns";
  if (!allowedActionsOf(sheet).has(action))
    return `sheet "${sheet.name}" is protected and does not allow ${change.kind === "insert" ? "inserting" : "deleting"} ${word} ("${action}" in its protection's "allow")`;
  if (change.kind === "delete" && deletesLockedCell(sheet, protection, change))
    return `sheet "${sheet.name}" is protected and the ${word} to delete hold locked cells`;
  return null;
}
