// Rows or columns inserted into, or deleted from, one sheet of a workbook, as Excel does it: the
// sheet's cells (values, formats and styles) move, cells in deleted rows or columns are gone, and
// every formula and defined name on every sheet has its references to that sheet moved with them (referenceShift.ts), conditional
// formats, notes, pivots, tables, data validation, scenarios, unlocked ranges and the sheet's layout included (conditionalFormatShift.ts,
// cellNoteShift.ts, pivotShift.ts, tableShift.ts, scenarioShift.ts, protectionShift.ts, sheetLayoutShift.ts), and filter views and slicers (filterViewShift.ts). A protected sheet refuses the
// change unless its protection allows it (protectedAxisChange.ts). Pure.

import { EXCEL_COLUMNS, EXCEL_ROWS } from "agentcalc/internal/excelGrid";
import { withReferencesShifted, type FormulaHome, type SheetAxisChange } from "agentcalc/internal/referenceShift";
import { sheetNameMatching } from "agentcalc/internal/sheetNames";
import { shiftedConditionalFormats } from "./conditionalFormatShift";
import { lastNoted, shiftedNotes } from "./cellNoteShift";
import { VALIDATION_FORMULA_KEYS } from "./conditionalFormatRewrite";
import { withFormulasRewritten } from "./formulaRewrite";
import { withMergesShifted } from "./mergedCells";
import { shiftedLayout } from "./sheetLayoutShift";
import { arrayFormulaCut, withArrayFormulasShifted } from "./arrayFormulaShift";
import { shiftedPivots } from "./pivotShift";
import { shiftedDataTables } from "./dataTableShift";
import { shiftedScenarios } from "./scenarioShift";
import { withFilterViewsShifted } from "./filterViewShift";
import { shiftedTables } from "./tableShift";
import { shiftedProtection } from "./protectionShift";
import { axisChangeRefusal } from "./protectedAxisChange";
import { isBlankStored } from "./blankStored";
import { cutText } from "./cutText";
import type { SpreadsheetSheet, StorableCell } from "./types";

const lastOf = (axis: SheetAxisChange["axis"]): number => (axis === "row" ? EXCEL_ROWS : EXCEL_COLUMNS);
const axisWord = (axis: SheetAxisChange["axis"]): string => (axis === "row" ? "row" : "column");

/** The 1-based index of the last written cell of a row; 0 when none is. */
const lastIn = (cells: readonly StorableCell[] | undefined): number =>
  (cells ?? []).reduce<number>((last, cell, index) => (isBlankStored(cell) ? last : index + 1), 0);

/** The 1-based index of the last written row or column of a sheet's cells; 0 when none is written. */
function lastWritten(data: readonly (readonly StorableCell[] | undefined)[], axis: SheetAxisChange["axis"]): number {
  if (axis === "column") return data.reduce((last, cells) => Math.max(last, lastIn(cells)), 0);
  return data.reduce((last, cells, index) => (lastIn(cells) > 0 ? index + 1 : last), 0);
}

/** Why the change cannot be made on `sheet`'s cells and notes, or null. */
function changeProblem({ data, notes }: SpreadsheetSheet, change: SheetAxisChange): string | null {
  const last = lastOf(change.axis);
  const word = axisWord(change.axis);
  if (!Number.isInteger(change.at) || change.at < 1 || change.at > last) return `the first ${word} is not on the sheet's grid`;
  if (!Number.isInteger(change.count) || change.count < 1) return `the number of ${word}s must be a whole number from 1`;
  if (change.kind === "delete" && change.at + change.count - 1 > last) return `the ${word}s to delete run past the sheet's grid`;
  const written = Math.max(lastWritten(data, change.axis), lastNoted(notes, change.axis));
  if (change.kind === "insert" && written >= change.at && written + change.count > last)
    return `inserting would push written cells or notes past the sheet's last ${word}`;
  return null;
}

/** `items` with `count` new entries made by `blank` before 0-based `index`, or without `count` entries from it. */
function spliced<T>(items: readonly T[], change: SheetAxisChange, blank: () => T): T[] {
  const index = change.at - 1;
  if (index >= items.length) return [...items];
  if (change.kind === "delete") return items.filter((_, position) => position < index || position >= index + change.count);
  return [...items.slice(0, index), ...Array.from({ length: change.count }, blank), ...items.slice(index)];
}

/** A sheet's cells with the rows or columns inserted or deleted. */
function movedCells(data: SpreadsheetSheet["data"], change: SheetAxisChange): SpreadsheetSheet["data"] {
  if (change.axis === "row") return spliced(data, change, (): StorableCell[] => []);
  return data.map((cells) => spliced(cells, change, (): StorableCell => null));
}

/** The changed sheet's cells, merges, layout (sheetLayoutShift.ts) and array formulas moved; any other sheet as it is. */
function movedSheet(sheet: SpreadsheetSheet, change: SheetAxisChange): SpreadsheetSheet {
  if (sheet.name !== change.sheet) return sheet;
  const data = movedCells(sheet.data, change);
  const merged = sheet.merges === undefined ? { ...sheet, data } : { ...sheet, data, merges: withMergesShifted(sheet.merges, change) };
  const laidOut = { ...merged, ...shiftedLayout(sheet, change) };
  const arrays = sheet.arrayFormulas === undefined ? laidOut : { ...laidOut, arrayFormulas: withArrayFormulasShifted(sheet.arrayFormulas, change) };
  return withFilterViewsShifted(arrays, change);
}

/** A sheet's conditional formats, notes, pivots, data tables, Excel tables, data validation, scenarios and unlocked ranges after `change`; one the sheet does not have stays absent. */
function withAsidesShifted(sheet: SpreadsheetSheet, home: FormulaHome, change: SheetAxisChange): SpreadsheetSheet {
  const formats = sheet.conditionalFormats === undefined ? {} : { conditionalFormats: shiftedConditionalFormats(sheet.conditionalFormats, home, change) };
  const notes = sheet.notes === undefined ? {} : { notes: shiftedNotes(sheet.notes, home, change) };
  const pivots = sheet.pivots === undefined ? {} : { pivots: shiftedPivots(sheet.pivots, home, change) };
  const validations =
    sheet.validations === undefined ? {} : { validations: shiftedConditionalFormats(sheet.validations, home, change, VALIDATION_FORMULA_KEYS) };
  const dataTables = sheet.dataTables === undefined ? {} : { dataTables: shiftedDataTables(sheet.dataTables, home, change) };
  const tables = Array.isArray(sheet.tables) ? { tables: shiftedTables(sheet.tables, home, change) } : {};
  const protection = sheet.protection === undefined ? {} : { protection: shiftedProtection(sheet.protection, home, change) };
  const scenarios = sheet.scenarios === undefined ? {} : { scenarios: shiftedScenarios(sheet.scenarios, home, change) };
  return { ...sheet, ...formats, ...notes, ...pivots, ...dataTables, ...tables, ...validations, ...protection, ...scenarios };
}

/** The workbook after `change`, or why it cannot be made; `change.sheet` is the sheet as written (any case). */
export function withAxisChange(sheets: readonly SpreadsheetSheet[], change: SheetAxisChange): SpreadsheetSheet[] | string {
  const sheetNames = sheets.map((sheet) => sheet.name);
  const name = sheetNameMatching(sheetNames, change.sheet);
  if (name === null) return `there is no sheet named "${cutText(change.sheet)}"`;
  const target = sheets[sheetNames.indexOf(name)];
  const problem =
    target === undefined ? null : (changeProblem(target, change) ?? axisChangeRefusal(target, change) ?? arrayFormulaCut(target.arrayFormulas, change));
  if (problem !== null) return problem;
  const named = { ...change, sheet: name };
  const moved = sheets.map((sheet) => movedSheet(sheet, named));
  const rewritten = withFormulasRewritten(moved, (formula, sheet) => withReferencesShifted(formula, { sheet, sheetNames }, named));
  return rewritten.map((sheet) => withAsidesShifted(sheet, { sheet: sheet.name, sheetNames }, named));
}
