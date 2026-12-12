// What a sort edit does on a calculated workbook: the range cut to the rows its sheet holds, the reasons it cannot
// run (sortEdit.ts), and the order its rows land in, read from the workbook's calculated values. Pure.

import { arrayFormulaRanges } from "../engine/arrayFormulaRanges";
import { isRowHiddenIn } from "../engine/hiddenRows";
import { indexToColumn } from "../engine/parser";
import type { CellBlock } from "./cellBlocks";
import type { CellArea } from "./errorOrigins";
import { areaName } from "./explainText";
import { readMerges } from "./mergedCells";
import { rangeWithinData, sortKeysProblem, sortObstacle, sortedNotes, sortedOrder, type SortKey, type SortObstacles } from "./sortEdit";
import type { SpreadsheetSheet } from "./types";
import type { Workbook } from "./workbookCells";
import { isBlankStored } from "./blankStored";

/** A sort that can run: the rows it covers and the row that lands at each of them. */
export interface SortPlanned {
  area: CellBlock;
  order: number[];
}

const isMultiCell = (block: CellBlock): boolean => block.bottom > block.top || block.right > block.left;

/** The hidden rows, merges, array formulas and spills of sheet `index` of `workbook`. */
function obstaclesOf(workbook: Workbook, index: number, sheet: SpreadsheetSheet): SortObstacles {
  const engineSheet = workbook.engineSheets[index];
  const arrays = [...arrayFormulaRanges(sheet.arrayFormulas).values()].map(({ row, col, rows, columns }) => ({
    top: row,
    left: col,
    bottom: row + rows - 1,
    right: col + columns - 1,
  }));
  return {
    hidden: (row) => isRowHiddenIn(engineSheet?.hiddenRows, row) || isRowHiddenIn(engineSheet?.filteredRows, row),
    merges: readMerges(sheet.merges).blocks,
    arrays,
    spills: (workbook.spills[index] ?? []).map(({ area }) => area).filter(isMultiCell),
  };
}

/** The sort of `area` on sheet `index` by `keys`, or why it cannot run. */
export function sortPlan(workbook: Workbook, index: number, area: CellBlock, keys: readonly SortKey[]): SortPlanned | string {
  const sheet = workbook.sheets[index];
  if (sheet === undefined) return "the sheet is not in the workbook";
  const problem = sortKeysProblem(area, keys);
  if (problem !== null) return problem;
  const within = rangeWithinData(area, sheet.data.length);
  if (within.bottom < within.top) return { area: within, order: [] };
  const obstacle = sortObstacle(within, obstaclesOf(workbook, index, sheet));
  if (obstacle !== null) return obstacle;
  const reading = {
    valueAt: (row: number, col: number): unknown => workbook.calculated[index]?.[row]?.[col],
    blankAt: (row: number, col: number): boolean => isBlankStored(sheet.data[row]?.[col]),
  };
  return { area: within, order: sortedOrder(within, keys, reading) };
}

/** `sheet`'s notes moved with the rows `plan` sorts; a sheet without notes is left without. */
export function sortedNotesOn(sheet: SpreadsheetSheet, plan: SortPlanned): void {
  if (sheet.notes !== undefined) sheet.notes = sortedNotes(sheet.notes, plan.area, plan.order);
}

/** The phrase naming a sort among the changes: `sorted Data!A2:F9 by C descending, then A`. */
export const sortChange = (area: CellArea, keys: readonly SortKey[]): string =>
  `sorted ${areaName(area, "")} by ${keys.map(({ column, descending }) => `${indexToColumn(column)}${descending ? " descending" : ""}`).join(", then ")}`;
