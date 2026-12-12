// The reply's sentence about an opened file's pivot tables not kept, and the dropped features without the one
// the pivot import now reads. Pure.

import { cutText } from "./cutText";
import { listedFew } from "./listedFew";
import type { PivotImportReport } from "./xlsxPivotImport";

const PIVOTS_FEATURE = "pivot tables";
/** The most pivots not kept the reply names before saying how many more there are. */
const LISTED = 10;

/** `dropped` without pivot tables once the file's pivots were read; the ones not kept are named by `xlsxPivotNote`. */
export const droppedAfterPivots = (dropped: readonly string[], report: PivotImportReport): string[] =>
  report.found ? dropped.filter((feature) => feature !== PIVOTS_FEATURE) : [...dropped];

/** The reply's sentence naming the pivot tables not kept, or "" when every one was. */
export function xlsxPivotNote(report: PivotImportReport): string {
  if (report.notKept.length === 0) return "";
  const named = report.notKept.map(({ sheet, pivot, reason }) => `${JSON.stringify(cutText(sheet))}!${cutText(pivot)} (${cutText(reason)})`);
  return ` Pivot tables not kept, their saved values left as cells: ${listedFew(named, ", ", LISTED)}.`;
}
