// What a sort edit does on a calculated workbook: the range cut to the rows its sheet holds, the reasons it cannot
// run (sortEdit.ts), and the order its rows land in, read from the workbook's calculated values. Pure.

import { arrayFormulaRanges } from "agentcalc/internal/arrayFormulaRanges";
import { isRowHiddenIn } from "agentcalc/internal/hiddenRows";
import { indexToColumn } from "agentcalc/internal/parser";
import type { CellBlock } from "./cellBlocks";
import type { CellArea } from "./errorOrigins";
import { areaName } from "./explainText";
import { readMerges } from "./mergedCells";
import { rangeWithinData, sortKeysProblem, sortObstacle, sortedNotes, sortedOrder, type SortKey, type SortObstacles } from "./sortEdit";
import type { SpreadsheetSheet, StorableCell } from "./types";
import type { Workbook } from "./workbookCells";
import { isBlankStored } from "./blankStored";
import { readCellStyle, type CellStyle } from "./cellStyle";
import { colourHex } from "./styleColour";
import { isRecord } from "agentcalc/internal/guards";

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

/** `area` on `sheet` (sheet `index` of `workbook`) cut to the rows the sheet holds, or why its rows cannot be moved
 *  as a sort moves them (sortEdit.ts): a range past the data is empty and has nothing in the way. */
export function movableRows(workbook: Workbook, index: number, sheet: SpreadsheetSheet, area: CellBlock): CellBlock | string {
  const within = rangeWithinData(area, sheet.data.length);
  if (within.bottom < within.top) return within;
  return sortObstacle(within, obstaclesOf(workbook, index, sheet)) ?? within;
}

/** The style a cell stores itself, not one a conditional format draws. */
const ownStyle = (cell: StorableCell | undefined): CellStyle | null => (isRecord(cell) ? readCellStyle(cell["s"]).style : null);

/** The sort of `area` on sheet `index` by `keys`, or why it cannot run. */
export function sortPlan(workbook: Workbook, index: number, area: CellBlock, keys: readonly SortKey[]): SortPlanned | string {
  const sheet = workbook.sheets[index];
  if (sheet === undefined) return "the sheet is not in the workbook";
  const problem = sortKeysProblem(area, keys);
  if (problem !== null) return problem;
  const within = movableRows(workbook, index, sheet, area);
  if (typeof within === "string") return within;
  if (within.bottom < within.top) return { area: within, order: [] };
  const reading = {
    valueAt: (row: number, col: number): unknown => workbook.calculated[index]?.[row]?.[col],
    blankAt: (row: number, col: number): boolean => isBlankStored(sheet.data[row]?.[col]),
    styleAt: (row: number, col: number): CellStyle | null => ownStyle(sheet.data[row]?.[col]),
  };
  return { area: within, order: sortedOrder(within, keys, reading) };
}

/** `sheet`'s notes moved with the rows `plan` sorts; a sheet without notes is left without. */
export function sortedNotesOn(sheet: SpreadsheetSheet, plan: SortPlanned): void {
  if (sheet.notes !== undefined) sheet.notes = sortedNotes(sheet.notes, plan.area, plan.order);
}

/** One level as the changes name it: `C descending`, `C in a custom order`, `C with fill #ffff00 on top`. */
function levelPhrase({ column, descending, rank }: SortKey): string {
  const letters = indexToColumn(column);
  if (rank === undefined) return `${letters}${descending ? " descending" : ""}`;
  if ("order" in rank) return `${letters} in a custom order${descending ? ", reversed" : ""}`;
  const [part, colour] = "fill" in rank ? ["fill", rank.fill] : ["text colour", rank.color];
  return `${letters} with ${part} ${colourHex(colour)} ${descending ? "at the bottom" : "on top"}`;
}

/** The phrase naming a sort among the changes: `sorted Data!A2:F9 by C descending, then A`. */
export const sortChange = (area: CellArea, keys: readonly SortKey[]): string => `sorted ${areaName(area, "")} by ${keys.map(levelPhrase).join(", then ")}`;
