// Pivots a workbook gives that are not drawn, for the reply to whoever wrote them: one that cannot be
// read, one whose anchor holds something or is an earlier pivot's, one whose source names no sheet,
// and fields its source's header row does not name. The card shows no table for them, so the reason
// would otherwise be invisible.

import { normalizeData, parseRangeBounds } from "../engine";
import { isEmptyCell } from "../engine/cellEmpty";
import { isRecord } from "../engine/guards";
import { anchorIsFree } from "../engine/pivotAnchors";
import { readPivotTables, type PivotTable } from "../engine/pivotTables";
import { sheetNameMatching } from "../engine/sheetNames";
import { splitSheetReference } from "../engine/sheetReference";
import { cellIdentity } from "../engine/functions/array-functions-math";
import { ERROR_SAMPLES } from "./calculationErrors";
import { sampleList, type StyleProblems } from "./styleProblems";
import type { SpreadsheetSheet } from "./types";

/** The sheet `pivot`'s source lies on, or undefined when it names a sheet the workbook lacks. */
function sourceSheet(pivot: PivotTable, sheets: readonly SpreadsheetSheet[], ownSheet: string): SpreadsheetSheet | undefined {
  const qualified = splitSheetReference(pivot.source);
  const names = sheets.map((sheet) => sheet.name);
  const name = qualified ? sheetNameMatching(names, qualified.sheetName) : ownSheet;
  return sheets.find((each) => each.name === name);
}

/** The header row's stored values, or null when it cannot be told from them: a formula, or no such sheet. */
function storedHeader(pivot: PivotTable, sheets: readonly SpreadsheetSheet[], ownSheet: string): unknown[] | null {
  const bounds = parseRangeBounds(splitSheetReference(pivot.source)?.ref ?? pivot.source);
  const sheet = sourceSheet(pivot, sheets, ownSheet);
  if (bounds === null || sheet === undefined) return null;
  const row = normalizeData(sheet.data)[bounds.startRow - 1] ?? [];
  const cells = Array.from({ length: bounds.endCol - bounds.startCol + 1 }, (_, offset): unknown => row[bounds.startCol + offset]);
  const values = cells.map((cell) => (isRecord(cell) ? cell["v"] : cell));
  const unreadable = values.every((_, index) => isEmptyCell(cells[index])) || values.some((value) => typeof value === "string" && value.startsWith("="));
  return unreadable ? null : values;
}

/** The fields `pivot` names that its header row does not hold. */
function missingFields(pivot: PivotTable, header: readonly unknown[]): string[] {
  const named = new Set(header.flatMap((value) => (typeof value === "string" ? [cellIdentity(value)] : [])));
  return [...pivot.rows, ...pivot.columns, ...pivot.values].filter((field) => !named.has(cellIdentity(field)));
}

/** Why a read pivot is not drawn as asked, or null when nothing stands in its way; `earlier` are the sheet's pivots before it. */
function placementProblem(pivot: PivotTable, earlier: readonly PivotTable[], sheet: SpreadsheetSheet, sheets: readonly SpreadsheetSheet[]): string | null {
  if (earlier.some((each) => each.at === pivot.at)) return `an earlier pivot is drawn at ${pivot.at}, so this one is not`;
  if (!anchorIsFree(normalizeData(sheet.data), pivot)) return `${pivot.at} holds something, so the pivot is not drawn`;
  if (sourceSheet(pivot, sheets, sheet.name) === undefined) return `${pivot.source} names a sheet the workbook does not have`;
  const header = storedHeader(pivot, sheets, sheet.name);
  const missing = header === null ? [] : missingFields(pivot, header);
  return missing.length === 0 ? null : `${pivot.source}'s header row has no field ${missing.map((field) => `"${field}"`).join(", ")}`;
}

/** Every problem of the workbook's pivots, sheet by sheet: `S: pivot 2: "rows" must list …`. */
export function pivotProblems(sheets: SpreadsheetSheet[]): StyleProblems {
  const found = sheets.flatMap((sheet) => {
    const { pivots, problems } = readPivotTables(sheet.pivots);
    const placed = pivots.flatMap((pivot, index) => {
      const problem = placementProblem(pivot, pivots.slice(0, index), sheet, sheets);
      return problem === null ? [] : [`pivot at ${pivot.at}: ${problem}`];
    });
    return [...problems, ...placed].map((problem) => `${sheet.name}: ${problem}`);
  });
  return { count: found.length, samples: found.slice(0, ERROR_SAMPLES) };
}

/** The reply's sentence about them, or "" when there are none. */
export function pivotProblemsNote(found: StyleProblems): string {
  if (found.count === 0) return "";
  return ` ${found.count} pivot problem(s): ${sampleList(found)}.`;
}
