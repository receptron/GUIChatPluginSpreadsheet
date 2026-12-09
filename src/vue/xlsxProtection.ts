// A sheet's protection in the Excel download: the sheet protected as Excel's own dialog does by default
// (objects and scenarios too, no password) with the actions it allows, and each unlocked cell's format
// marked unlocked through the cell-style patch (xlsxStyles.ts). Pure.

import * as XLSX from "xlsx";
import type { ProtectedAction, SheetProtection } from "../core/sheetProtection";
import { unlockedCells } from "../core/unlockedCells";
import type { CellStyle } from "../core/cellStyle";
import type { CellLook } from "./xlsxStyles";

/** What SheetJS writes as `<sheetProtection sheet="1" objects="1" scenarios="1"/>`, each allowed action
 *  as `insertRows="0"` and so on: SheetJS, as OOXML, names what is protected, so `false` allows it. */
export const sheetProtect = (allowed: ReadonlySet<ProtectedAction>): XLSX.ProtectInfo => ({
  objects: true,
  scenarios: true,
  ...Object.fromEntries([...allowed].map((action) => [action, false])),
});

/** `styled` with each cell `protection` unlocks marked so, a cell without a style given none but that. */
export function withUnlocked(styled: ReadonlyMap<string, CellStyle>, protection: SheetProtection | null): Map<string, CellLook> {
  const looks = new Map<string, CellLook>(styled);
  if (protection === null) return looks;
  unlockedCells(protection).cells.forEach(({ row, col }) => {
    const ref = XLSX.utils.encode_cell({ r: row, c: col });
    looks.set(ref, { ...looks.get(ref), unlocked: true });
  });
  return looks;
}
