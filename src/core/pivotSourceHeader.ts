// A pivot's source as the stored cells hold it: the sheet it lies on, and its header row's values when they can
// be told without calculating (no formula among them). Pure.

import { normalizeData, parseRangeBounds } from "../engine";
import { isEmptyCell } from "../engine/cellEmpty";
import { isRecord } from "../engine/guards";
import type { PivotTable } from "../engine/pivotTables";
import { sheetNameMatching } from "../engine/sheetNames";
import { splitSheetReference } from "../engine/sheetReference";
import type { SpreadsheetSheet } from "./types";

/** The sheet `pivot`'s source lies on, or undefined when it names a sheet the workbook lacks. */
export function sourceSheet(pivot: PivotTable, sheets: readonly SpreadsheetSheet[], ownSheet: string): SpreadsheetSheet | undefined {
  const qualified = splitSheetReference(pivot.source);
  const names = sheets.map((sheet) => sheet.name);
  const name = qualified ? sheetNameMatching(names, qualified.sheetName) : ownSheet;
  return sheets.find((each) => each.name === name);
}

/** The header row's stored values, or null when it cannot be told from them: a formula, or no such sheet. */
export function storedHeader(pivot: PivotTable, sheets: readonly SpreadsheetSheet[], ownSheet: string): unknown[] | null {
  const bounds = parseRangeBounds(splitSheetReference(pivot.source)?.ref ?? pivot.source);
  const sheet = sourceSheet(pivot, sheets, ownSheet);
  if (bounds === null || sheet === undefined) return null;
  const row = normalizeData(sheet.data)[bounds.startRow - 1] ?? [];
  const cells = Array.from({ length: bounds.endCol - bounds.startCol + 1 }, (_, offset): unknown => row[bounds.startCol + offset]);
  const values = cells.map((cell) => (isRecord(cell) ? cell["v"] : cell));
  const unreadable = values.every((_, index) => isEmptyCell(cells[index])) || values.some((value) => typeof value === "string" && value.startsWith("="));
  return unreadable ? null : values;
}
