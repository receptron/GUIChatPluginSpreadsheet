// Rows or columns inserted into, or deleted from, one sheet of a workbook, as Excel does it: the
// sheet's cells (values, formats and styles) move, cells in deleted rows or columns are gone, and
// every formula and defined name on every sheet has its references to that sheet moved with them (referenceShift.ts),
// conditional formats included (conditionalFormatShift.ts). Pure.

import { EXCEL_COLUMNS, EXCEL_ROWS } from "../engine/excelGrid";
import { withReferencesShifted, type FormulaHome, type SheetAxisChange } from "../engine/referenceShift";
import { isDefinedNameSpec, type DefinedNameSpec } from "../engine/definedNames";
import { sheetNameMatching } from "../engine/sheetNames";
import { shiftedConditionalFormats } from "./conditionalFormatShift";
import { formulaIn, isBlankStored } from "./workbookCells";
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

/** Why the change cannot be made on `sheet`'s cells, or null. */
function changeProblem(data: SpreadsheetSheet["data"], change: SheetAxisChange): string | null {
  const last = lastOf(change.axis);
  const word = axisWord(change.axis);
  if (!Number.isInteger(change.at) || change.at < 1 || change.at > last) return `the first ${word} is not on the sheet's grid`;
  if (!Number.isInteger(change.count) || change.count < 1) return `the number of ${word}s must be a whole number from 1`;
  if (change.kind === "delete" && change.at + change.count - 1 > last) return `the ${word}s to delete run past the sheet's grid`;
  const written = lastWritten(data, change.axis);
  if (change.kind === "insert" && written >= change.at && written + change.count > last)
    return `inserting would push written cells past the sheet's last ${word}`;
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

/** A cell with its formula's references moved; any other cell as it is. */
function shiftedCell(cell: StorableCell, home: { sheet: string; sheetNames: readonly string[] }, change: SheetAxisChange): StorableCell {
  const formula = formulaIn(cell);
  if (formula === null) return cell;
  const shifted = withReferencesShifted(formula, home, change);
  if (shifted === formula) return cell;
  return typeof cell === "object" && cell !== null ? { ...cell, v: shifted } : shifted;
}

/** A definition's references moved as a formula's are; a definition written without = is a constant and stays. */
function shiftedDefinition(spec: DefinedNameSpec, home: FormulaHome, change: SheetAxisChange): DefinedNameSpec {
  if (!spec.refersTo.trimStart().startsWith("=")) return spec;
  const refersTo = withReferencesShifted(spec.refersTo, home, change);
  return refersTo === spec.refersTo ? spec : { ...spec, refersTo };
}

/** `sheet` with its cells' formulas, its conditional formats and its names' definitions moved, `data` being its cells after the change. */
function shiftedSheet(sheet: SpreadsheetSheet, data: SpreadsheetSheet["data"], home: FormulaHome, change: SheetAxisChange): SpreadsheetSheet {
  const cellsMoved = { ...sheet, data: data.map((cells) => cells.map((cell) => shiftedCell(cell, home, change))) };
  const formatsMoved =
    sheet.conditionalFormats === undefined
      ? cellsMoved
      : { ...cellsMoved, conditionalFormats: shiftedConditionalFormats(sheet.conditionalFormats, home, change) };
  if (!Array.isArray(sheet.names)) return formatsMoved;
  return { ...formatsMoved, names: sheet.names.map((entry) => (isDefinedNameSpec(entry) ? shiftedDefinition(entry, home, change) : entry)) };
}

/** The workbook after `change`, or why it cannot be made; `change.sheet` is the sheet as written (any case). */
export function withAxisChange(sheets: readonly SpreadsheetSheet[], change: SheetAxisChange): SpreadsheetSheet[] | string {
  const sheetNames = sheets.map((sheet) => sheet.name);
  const name = sheetNameMatching(sheetNames, change.sheet);
  if (name === null) return `there is no sheet named "${change.sheet}"`;
  const target = sheets[sheetNames.indexOf(name)];
  const problem = target === undefined ? null : changeProblem(target.data, change);
  if (problem !== null) return problem;
  const named = { ...change, sheet: name };
  return sheets.map((sheet) => {
    const data = sheet.name === name ? movedCells(sheet.data, named) : sheet.data;
    return shiftedSheet(sheet, data, { sheet: sheet.name, sheetNames }, named);
  });
}
