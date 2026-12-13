// Each sheet's pivots the Download writes as Excel pivot tables (xlsxPivotPlan.ts), read from the sheets as the
// calculation saw them: the source's values from its own sheet, the drawn table from the pivot's sheet. Pure.

import type { SheetData } from "agentcalc/internal/index";
import { sameSheetName, unquotedSheetName } from "agentcalc/internal/sheetNames";
import { pivotPlan } from "./xlsxPivotPlan";
import type { SheetForExport } from "./xlsxCells";
import type { SheetPivots } from "./xlsxPivotTables";

/** The sheet a pivot's source names, else the pivot's own sheet. */
const sourceSheetOf = (source: string, own: string): string => {
  const bang = source.lastIndexOf("!");
  return bang < 0 ? own : unquotedSheetName(source.slice(0, bang));
};

/** Each sheet's pivots that Excel's pivot table can describe, as plans. */
export function sheetPivots(sheets: readonly SheetData[], exports: readonly (SheetForExport | undefined)[]): SheetPivots[] {
  return sheets.map((sheet, sheetIndex) => {
    const plans = (sheet.pivots ?? []).flatMap((pivot) => {
      const sourceName = sourceSheetOf(pivot.source, sheet.name);
      const source = sheets.findIndex((each) => sameSheetName(each.name, sourceName));
      const name = sheets[source]?.name;
      const plan = name === undefined ? null : pivotPlan(pivot, name, exports[source]?.values ?? [], exports[sheetIndex]?.spills ?? []);
      return plan === null ? [] : [plan];
    });
    return { sheetIndex, pivots: plans };
  });
}
