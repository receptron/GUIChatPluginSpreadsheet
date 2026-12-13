// The values pivots' anchors calculate to, for the reply's pivot problems: the workbook is calculated
// only when a pivot is asked about, so a workbook without pivots costs nothing.

import type { CustomFunctionSet } from "agentcalc/internal/customFunctions";
import type { PivotAnchorValue } from "./pivotProblems";
import type { SpreadsheetSheet } from "./types";
import { calculatedAt, calculatedWorkbook, type Workbook } from "./workbookCells";

/** Each pivot's calculated anchor value, the workbook calculated once on the first ask. */
export function pivotAnchorValues(sheets: SpreadsheetSheet[], functions: CustomFunctionSet): PivotAnchorValue {
  const calculated: { workbook?: Workbook } = {};
  return (sheet, pivot) => {
    calculated.workbook ??= calculatedWorkbook(sheets, functions);
    return calculatedAt(calculated.workbook, sheet, pivot.anchor.row, pivot.anchor.col);
  };
}
