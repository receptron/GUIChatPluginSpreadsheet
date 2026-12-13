/**
 * A parsed formula written as an Excel file stores it: newer functions under `_xlfn.` (and
 * `_xlfn._xlws.`), a spill of a cell as `_xlfn.ANCHORARRAY(A1)`, references in capitals, sheet names
 * quoted where Excel needs quotes, and brackets only where precedence needs them. Pure.
 */

import type { FormulaNode, ReferenceNode, SheetPrefix } from "./excelFormulaAst";
import { PREFIXED_FUNCTION_NAMES, WORKSHEET_ONLY_FUNCTION_NAMES } from "./excelFunctionNames";
import { printFormula, type FormulaDialect } from "./formulaPrinter";
import { writtenSheetPrefix } from "agentcalc/internal/sheetNames";

/** A sheet prefix with its `!` (writtenSheetPrefix in sheetNames.ts). */
const sheetPrefix = (sheet: SheetPrefix | undefined): string =>
  sheet === undefined ? "" : writtenSheetPrefix(sheet.last === undefined ? [sheet.first] : [sheet.first, sheet.last]);

/** The name a call to `name` is stored under: `_xlfn._xlws.` for worksheet-only functions, `_xlfn.` for newer ones. */
function storedCallName(name: string): string {
  if (WORKSHEET_ONLY_FUNCTION_NAMES.has(name)) return `_xlfn._xlws.${name}`;
  return PREFIXED_FUNCTION_NAMES.has(name) ? `_xlfn.${name}` : name;
}

const dollar = (absolute: boolean): string => (absolute ? "$" : "");

function printReference(node: ReferenceNode): string {
  if (node.kind === "cell") return `${sheetPrefix(node.sheet)}${dollar(node.columnAbsolute)}${node.column}${dollar(node.rowAbsolute)}${node.row}`;
  if (node.kind === "column") return `${sheetPrefix(node.sheet)}${dollar(node.absolute)}${node.column}`;
  if (node.kind === "row") return `${sheetPrefix(node.sheet)}${dollar(node.absolute)}${node.row}`;
  return `${sheetPrefix(node.sheet)}${node.name}`;
}

const EXCEL: FormulaDialect = {
  callName: storedCallName,
  argumentSeparator: ",",
  arrayColumnSeparator: ",",
  arrayRowSeparator: ";",
  operator: (operator) => operator,
  number: (text) => text,
  boolean: (value) => (value ? "TRUE" : "FALSE"),
  reference: printReference,
  range: () => null,
  anchoredSpill: (_cell, printed) => `${storedCallName("ANCHORARRAY")}(${printed})`,
  otherSpill: (printedOperand) => `${printedOperand}#`,
};

/** `root` as an Excel file's `<f>` holds it, without the `=`. */
export const printExcelFormula = (root: FormulaNode): string => printFormula(root, EXCEL);
