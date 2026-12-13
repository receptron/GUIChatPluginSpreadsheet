// Whether the engine reads a formula's text: calculated alone on its sheet, every cell empty but the workbook's sheets,
// names and tables there, it gives something other than the #ERROR! a formula Excel cannot read gives (an operator out
// of place, an unclosed text or call). A reference to a missing sheet or name would answer its own error first, which
// is why they are there; a workbook function is not loaded, so a call to one still answers #NAME? first. A formula
// reading its own cell would answer a circular reference first too, so such a one is tried again at a second cell.

import { calculateSheet, type SheetData } from "agentcalc/internal/index";
import { isSpreadsheetErrorValue } from "agentcalc/internal/spreadsheet-errors";
import type { SpreadsheetSheet } from "./types";

const UNREADABLE = "#ERROR!";

/** The cells the formula is tried at, by their row and column (0-based): A1, then C3. */
const [FIRST_PLACE, SECOND_PLACE] = [0, 2];

/** The workbook's sheets with no cells: their names, defined names and tables, which a formula's references find. */
export const emptySheetsOf = (sheets: readonly SpreadsheetSheet[]): SheetData[] =>
  sheets.map(({ name, names, tables }) => ({ name, data: [], ...(names === undefined ? {} : { names }), ...(tables === undefined ? {} : { tables }) }));

/** The formula calculated alone at row and column `at` of sheet `sheet`: its answer, or null when it reads its own cell. */
function aloneAt(formula: string, workbook: readonly SheetData[], sheet: string, at: number): { answer: unknown } | null {
  const data = Array.from({ length: at + 1 }, (_, row) => (row === at ? [...Array.from({ length: at }, () => null), formula] : []));
  const own = workbook.find((each) => each.name === sheet) ?? { name: sheet, data: [] };
  const probe = { ...own, data };
  const calculated = calculateSheet(probe, [probe, ...workbook.filter((each) => each !== own)], { skipFormatting: true });
  const circular = calculated.errors.some((error) => error.type === "circular");
  return circular ? null : { answer: calculated.data[at]?.[at] };
}

/** Whether the engine reads `formula`, written on sheet `sheet` of `workbook` (`emptySheetsOf`); one reading its own cell at
 *  both places tried counts as read. */
export function formulaReadable(formula: string, workbook: readonly SheetData[], sheet: string): boolean {
  const alone = aloneAt(formula, workbook, sheet, FIRST_PLACE) ?? aloneAt(formula, workbook, sheet, SECOND_PLACE);
  return !(alone !== null && isSpreadsheetErrorValue(alone.answer) && alone.answer.code === UNREADABLE);
}
