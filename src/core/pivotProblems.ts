// Pivots a workbook gives that are not drawn, for the reply to whoever wrote them: one that cannot be
// read, one whose anchor holds something or is an earlier pivot's, one whose source names no sheet,
// fields its source's header row does not name, and, when no such reason can be told from the stored
// cells, one whose anchor calculates to an error. The card shows only an error or nothing for them.

import { errorCodeOf } from "agentcalc/internal/spreadsheet-errors";
import { normalizeData } from "agentcalc/internal/index";
import { anchorIsFree } from "agentcalc/internal/pivotAnchors";
import { readPivotTables } from "agentcalc/internal/pivotTables";
import type { PivotTable } from "agentcalc/internal/pivotSpec";
import { cellIdentity } from "agentcalc/internal/functions/array-functions-math";
import { sourceSheet, storedHeader } from "./pivotSourceHeader";
import { sampleList, type StyleProblems } from "./styleProblems";
import { cutText } from "./cutText";
import { listedFew, ERROR_SAMPLES } from "./listedFew";
import type { SpreadsheetSheet } from "./types";

/** The fields `pivot` names that its header row does not hold. */
function missingFields(pivot: PivotTable, header: readonly unknown[]): string[] {
  const named = new Set(header.flatMap((value) => (typeof value === "string" ? [cellIdentity(value)] : [])));
  return [...pivot.rows, ...pivot.columns, ...pivot.values, ...pivot.filters.map((filter) => filter.field)].filter((field) => !named.has(cellIdentity(field)));
}

/** The value a pivot's anchor calculates to, given its sheet's index; the caller calculates the workbook. */
export type PivotAnchorValue = (sheet: number, pivot: PivotTable) => unknown;

const NOTHING_CALCULATED: PivotAnchorValue = () => undefined;

/** Why a read pivot is not drawn as asked, as far as the stored cells tell, or null; `earlier` are the sheet's pivots before it. */
function storedProblem(pivot: PivotTable, earlier: readonly PivotTable[], sheet: SpreadsheetSheet, sheets: readonly SpreadsheetSheet[]): string | null {
  if (earlier.some((each) => each.at === pivot.at)) return `an earlier pivot is drawn at ${pivot.at}, so this one is not`;
  if (!anchorIsFree(normalizeData(sheet.data), pivot)) return `${pivot.at} holds something, so the pivot is not drawn`;
  if (sourceSheet(pivot, sheets, sheet.name) === undefined) return `${cutText(pivot.source)} names a sheet the workbook does not have`;
  const header = storedHeader(pivot, sheets, sheet.name);
  const missing = header === null ? [] : missingFields(pivot, header);
  return missing.length === 0
    ? null
    : `${cutText(pivot.source)}'s header row has no field ${listedFew(
        missing.map((field) => `"${cutText(field)}"`),
        ", ",
      )}`;
}

/** The problems of one sheet's pivots, each `pivot 2: …` or `pivot at H2: …`. */
function sheetPivotProblems(sheets: SpreadsheetSheet[], index: number, anchorValue: PivotAnchorValue): string[] {
  const sheet = sheets[index];
  if (sheet === undefined) return [];
  const { pivots, problems } = readPivotTables(sheet.pivots);
  const placed = pivots.flatMap((pivot, order) => {
    const stored = storedProblem(pivot, pivots.slice(0, order), sheet, sheets);
    const error = stored === null ? errorCodeOf(anchorValue(index, pivot)) : null;
    const problem = stored ?? (error === null ? null : `it draws ${error}`);
    return problem === null ? [] : [`pivot at ${pivot.at}: ${problem}`];
  });
  return [...problems, ...placed].map((problem) => `${cutText(sheet.name)}: ${problem}`);
}

/** Every problem of the workbook's pivots, sheet by sheet: `S: pivot 2: "rows" must list …`. */
export function pivotProblems(sheets: SpreadsheetSheet[], anchorValue: PivotAnchorValue = NOTHING_CALCULATED): StyleProblems {
  const found = sheets.flatMap((_, index) => sheetPivotProblems(sheets, index, anchorValue));
  return { count: found.length, samples: found.slice(0, ERROR_SAMPLES) };
}

/** The reply's sentence about them, or "" when there are none. */
export function pivotProblemsNote(found: StyleProblems): string {
  if (found.count === 0) return "";
  return ` ${found.count} pivot problem(s): ${sampleList(found)}.`;
}
