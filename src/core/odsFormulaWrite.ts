// A formula as an Excel file stores it (`SUM(A1:B2,Data!C3)`, `_xlfn.` prefixes and all) written as an OpenDocument
// spreadsheet stores it, in OpenFormula as LibreOffice writes it (`of:=SUM([.A1:.B2];[$Data.C3])`): the reverse of
// odsFormula.ts. Pure; null for a formula OpenFormula cannot hold, which the file then keeps as its value.

import { nodesOf, type CellNode, type ColumnNode, type FormulaNode, type ReferenceNode, type RowNode, type SheetPrefix } from "../vue/excelFormulaAst";
import { parseExcelFormula } from "../vue/excelFormulaParser";
import { printFormula, UnwritableFormula, type FormulaDialect } from "../vue/formulaPrinter";
import { isLibreOfficeFunction, odsFunctionName } from "./odsFunctionNames";
import { excelFormulaOfOds } from "./odsFormula";
import { importedFormula } from "./xlsxFormulaImport";
import { withLegacyIntersections } from "./legacyIntersections";

const BARE_SHEET_NAME = /^[\p{L}_][\p{L}\p{N}_]*$/u;
const OPERATORS: Readonly<Record<string, string>> = { " ": "!", ",": "~" };

type Endpoint = CellNode | ColumnNode | RowNode;

/** A sheet as a reference names it, absolute as LibreOffice writes it: `$Data`, `$'My data'`. */
export const odsSheetName = (name: string): string => `$${BARE_SHEET_NAME.test(name) ? name : `'${name.replaceAll("'", "''")}'`}`;

const dollar = (absolute: boolean): string => (absolute ? "$" : "");

/** One end of a reference after its sheet: `.A1`, `.$A`, `.3`. */
function address(node: Endpoint): string {
  if (node.kind === "cell") return `.${dollar(node.columnAbsolute)}${node.column}${dollar(node.rowAbsolute)}${node.row}`;
  return node.kind === "column" ? `.${dollar(node.absolute)}${node.column}` : `.${dollar(node.absolute)}${node.row}`;
}

const sheetPart = (sheet: string | undefined): string => (sheet === undefined ? "" : odsSheetName(sheet));

/** A range from `left` to `right`, with the sheet each end names; a 3-D span's last sheet goes on the right end. */
function rangeText(left: Endpoint, right: Endpoint): string {
  const lastSheet = right.sheet?.first ?? left.sheet?.last;
  return `${sheetPart(left.sheet?.first)}${address(left)}:${sheetPart(lastSheet)}${address(right)}`;
}

const isEndpoint = (node: FormulaNode): node is Endpoint => node.kind === "cell" || node.kind === "column" || node.kind === "row";

/** Whether two ends make one range OpenFormula writes in one bracket: the same kind, and at most one 3-D span. */
const joins = (left: FormulaNode, right: FormulaNode): [Endpoint, Endpoint] | null =>
  isEndpoint(left) &&
  isEndpoint(right) &&
  left.kind === right.kind &&
  right.sheet?.last === undefined &&
  (left.sheet?.last === undefined || right.sheet === undefined)
    ? [left, right]
    : null;

/** A defined name, which OpenFormula writes without a sheet: one qualified by another sheet than `sheetName` cannot be said. */
function nameText(name: string, sheet: SheetPrefix | undefined, sheetName: string): string {
  if (sheet !== undefined && (sheet.last !== undefined || sheet.first.toUpperCase() !== sheetName.toUpperCase())) throw new UnwritableFormula(name);
  return name;
}

function referenceText(node: ReferenceNode, sheetName: string): string {
  if (node.kind === "name") return nameText(node.name, node.sheet, sheetName);
  // A whole column or row left alone in a range chain is written bare, as LibreOffice writes `3:8:2` (`[.3:.8]:2`).
  if (node.kind !== "cell" && node.sheet !== undefined) throw new UnwritableFormula("a whole column or row on a sheet alone");
  if (node.kind !== "cell") return address(node).slice(1);
  return node.sheet?.last === undefined ? `[${sheetPart(node.sheet?.first)}${address(node)}]` : `[${rangeText(node, { ...node, sheet: undefined })}]`;
}

/** OpenFormula as LibreOffice writes it, for a formula on the sheet named `sheetName`. */
const odsDialect = (sheetName: string): FormulaDialect => ({
  callName: odsFunctionName,
  argumentSeparator: ";",
  arrayColumnSeparator: ";",
  arrayRowSeparator: "|",
  operator: (operator) => OPERATORS[operator] ?? operator,
  number: (text) => (text.startsWith(".") ? `0${text}` : text),
  boolean: (value, inArray) => `${value ? "TRUE" : "FALSE"}${inArray ? "" : "()"}`,
  reference: (node) => referenceText(node, sheetName),
  range: (left, right) => {
    const ends = joins(left, right);
    return ends === null ? null : `[${rangeText(...ends)}]`;
  },
  anchoredSpill: (_cell, printed) => `${odsFunctionName("ANCHORARRAY")}(${printed})`,
  otherSpill: () => {
    throw new UnwritableFormula("a spill of anything but one cell");
  },
});

/** An Excel stored formula (without `=`) as its tree, null when Excel's grammar cannot read it. */
const treeOf = (stored: string): FormulaNode | null => parseExcelFormula(stored, "stored");

/** `tree` in OpenFormula without its `of:=`, or null when a part of it cannot be said. */
function printedFormula(tree: FormulaNode, sheetName: string): string | null {
  try {
    return printFormula(tree, odsDialect(sheetName));
  } catch (error) {
    if (error instanceof UnwritableFormula) return null;
    throw error;
  }
}

/** Whether `body` (OpenFormula) means otherwise when read with implicit intersection, as LibreOffice and the .ods import
 *  read a formula that is not an array formula: where Excel 365 would show an `@` in it (legacyIntersections.ts). */
function intersects(body: string): boolean {
  const excel = excelFormulaOfOds(body);
  const read = excel === null ? null : importedFormula(excel, new Set());
  return read !== null && "formula" in read && withLegacyIntersections(read.formula) !== read.formula;
}

/** A written cell formula: the attribute's text, the functions in it LibreOffice does not have, and whether it must be an
 *  array formula to mean what it means in Excel 365. */
export interface OdsCellFormula {
  formula: string;
  lacking: string[];
  intersects: boolean;
}

// A spill (`A1#`) is written as the call Excel stores it as, ANCHORARRAY.
const calledName = (node: FormulaNode): string[] => (node.kind === "call" ? [node.name] : node.kind === "spill" ? ["ANCHORARRAY"] : []);

/** A cell's formula as an .ods file holds it; null when it cannot be written. */
export function odsCellFormula(stored: string, sheetName: string): OdsCellFormula | null {
  const tree = treeOf(stored);
  const body = tree === null ? null : printedFormula(tree, sheetName);
  if (tree === null || body === null) return null;
  const calls = nodesOf(tree).flatMap((node) => calledName(node));
  return { formula: `of:=${body}`, lacking: calls.filter((name) => !isLibreOfficeFunction(odsFunctionName(name))), intersects: intersects(body) };
}

/** What a defined name holds, as an .ods file defines it: a range's address (`$Data.$B$1:.$B$3`), an expression, or null. */
export function odsNameDefinition(stored: string, sheetName: string): { range: string } | { expression: string } | null {
  const tree = treeOf(stored);
  if (tree === null) return null;
  if (tree.kind === "cell" && tree.sheet !== undefined && tree.sheet.last === undefined) return { range: `${odsSheetName(tree.sheet.first)}${address(tree)}` };
  const ends = tree.kind === "binary" && tree.operator === ":" && tree.apart !== true ? joins(tree.left, tree.right) : null;
  if (ends !== null && ends[0].sheet !== undefined && ends[0].sheet.last === undefined) return { range: rangeText(...ends) };
  const expression = printedFormula(tree, sheetName);
  return expression === null ? null : { expression };
}
