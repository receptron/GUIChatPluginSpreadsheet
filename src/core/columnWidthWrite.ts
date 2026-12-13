// A column width the card's drag (or double-click back to the content's width) writes into a sheet's `columns`
// (sheetLayout.ts). The column's own width-only entries are replaced, so dragging again does not grow the list. Pure.

import { isRecord } from "agentcalc/internal/guards";
import { indexToColumn } from "agentcalc/internal/parser";
import { readSheetLayout, WIDEST_COLUMN_PX } from "./sheetLayout";
import { protectionOf } from "./sheetProtection";
import type { SpreadsheetSheet } from "./types";

const WIDTH_ONLY_KEYS: ReadonlySet<string> = new Set(["column", "width"]);

/** Whether the layout reads `entry`, cleanly, as a width for the one column `col` (0-based) and nothing else. */
function isOwnWidthEntry(entry: unknown, col: number): boolean {
  if (!isRecord(entry) || !Object.keys(entry).every((key) => WIDTH_ONLY_KEYS.has(key))) return false;
  const read = readSheetLayout({ columns: [entry] });
  const [span] = read.layout.columns;
  return read.problems.length === 0 && read.layout.columns.length === 1 && span?.first === col && span.last === col && span.size !== undefined;
}

/** `sheet` with column `col` (0-based) given `width_px`, or, given null, its own width entries dropped so it takes its content's
 *  width (a range entry still widening it stays); `sheet` itself when that changes nothing. Null when `columns` is there but not a list. */
export function withColumnWidthWritten(sheet: SpreadsheetSheet, col: number, width_px: number | null): SpreadsheetSheet | null {
  const written: unknown = sheet.columns;
  if (written !== undefined && !Array.isArray(written)) return null;
  const kept = (written ?? []).filter((entry: unknown) => !isOwnWidthEntry(entry, col));
  const width = width_px === null ? [] : [{ column: indexToColumn(col), width: Math.min(WIDEST_COLUMN_PX, Math.max(1, Math.round(width_px))) }];
  if (width_px === null && kept.length === (written ?? []).length) return sheet;
  const columns = [...kept, ...width];
  return { ...sheet, columns };
}

/** `sheets` with the width written on sheet `sheetIndex`; null when it changes nothing, there is no such sheet, it is protected (Excel refuses
 *  resizing a protected sheet's columns unless told to, which the workbook cannot say yet), or its `columns` is not a list. */
export function withSheetColumnWidth(sheets: readonly SpreadsheetSheet[], sheetIndex: number, col: number, width_px: number | null): SpreadsheetSheet[] | null {
  const sheet = sheets[sheetIndex];
  if (sheet === undefined || protectionOf(sheet) !== null) return null;
  const changed = withColumnWidthWritten(sheet, col, width_px);
  if (changed === null || changed === sheet) return null;
  return sheets.map((each, index) => (index === sheetIndex ? changed : each));
}
