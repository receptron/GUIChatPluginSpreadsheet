/**
 * The reference atoms of Excel's grammar: a word read as a cell, a boolean or a name, a sheet
 * prefix (`Data!`, `'My data'!`, `Jan:Mar!`, `'Q1:Q2'!`), and a column or row as a range's end. Pure.
 */

import { isOnExcelGrid } from "agentcalc/internal/excelGrid";
import { isOther, type FormulaToken } from "agentcalc/internal/formulaTokens";
import { isNameSpelling } from "agentcalc/internal/nameCharacters";
import type { FormulaNode, SheetPrefix } from "./excelFormulaAst";
import { FormulaSyntaxError, touching, type FormulaCursor } from "./excelFormulaCursor";

// A row has no leading zero: `A01` is not a cell to read as `A1`.
const CELL = /^(\$?)([A-Za-z]{1,3})(\$?)([1-9]\d*)$/;
const COLUMN = /^(\$?)([A-Za-z]{1,3})$/;
const ROW = /^(\$?)([1-9]\d*)$/;
const BOOLEAN = /^(?:TRUE|FALSE)$/i;
const QUOTED_SHEET = /^'((?:[^']|'')+)'$/;

/** A word that is not a call: TRUE or FALSE, a cell on Excel's grid, or a name. */
export function wordNode(word: string, sheet?: SheetPrefix): FormulaNode {
  if (sheet === undefined && BOOLEAN.test(word)) return { kind: "boolean", value: word.toUpperCase() === "TRUE" };
  const [, columnDollar, column, rowDollar, row] = CELL.exec(word) ?? [];
  if (column === undefined || row === undefined || !isOnExcelGrid(word)) return { kind: "name", name: word, ...(sheet && { sheet }) };
  const cell = { column: column.toUpperCase(), row: Number(row), columnAbsolute: columnDollar === "$", rowAbsolute: rowDollar === "$" };
  return { kind: "cell", ...cell, ...(sheet && { sheet }) };
}

/** A bare name or number as an end of a range: a whole column (`B`, `$B`) or row (`3`, `$3`) on the grid. */
export function asRangeEnd(node: FormulaNode): FormulaNode {
  const text = node.kind === "name" ? node.name : node.kind === "number" && node.text;
  if (typeof text !== "string" || !isOnExcelGrid(text)) return node;
  const sheet = node.kind === "name" ? node.sheet : undefined;
  const [, columnDollar, column] = COLUMN.exec(text) ?? [];
  if (column !== undefined) return { kind: "column", column: column.toUpperCase(), absolute: columnDollar === "$", ...(sheet && { sheet }) };
  const [, rowDollar, row] = ROW.exec(text) ?? [];
  return row === undefined ? node : { kind: "row", row: Number(row), absolute: rowDollar === "$", ...(sheet && { sheet }) };
}

/** The sheet a quoted name (`'It''s'`) or a bare one spelled as a name names; null for any other token. */
function sheetName(token: FormulaToken | undefined): string | null {
  if (token?.kind === "word") return isNameSpelling(token.text) ? token.text : null;
  if (token?.kind !== "sheet") return null;
  const [, quoted] = QUOTED_SHEET.exec(token.text) ?? [];
  if (quoted === undefined) throw new FormulaSyntaxError("unclosed sheet name");
  return quoted.replaceAll("''", "'");
}

/** One sheet, or a span: a sheet's name cannot hold `:`, so a quoted `'Q1:Q2'` is the span Excel writes. */
function prefixOf(first: string, last: string | null): SheetPrefix {
  if (last !== null) return { first, last };
  const parts = first.split(":");
  if (parts.length === 1) return { first };
  const [start = "", end = ""] = parts;
  if (parts.length !== 2 || start === "" || end === "") throw new FormulaSyntaxError("not a sheet span");
  return { first: start, last: end };
}

/** Whether a token can open a 3-D span: not a bare cell, which `:` joins to a range (`A1:Data!B1`). */
const opensSpan = (token: FormulaToken | undefined): boolean => token?.kind === "sheet" || (token?.kind === "word" && wordNode(token.text).kind !== "cell");

/** The sheet prefix at the cursor, stepped past with its `!`; null, the cursor unmoved, when none stands there. */
export function readSheetPrefix(cursor: FormulaCursor): SheetPrefix | null {
  const start = cursor.at;
  const first = sheetName(touching(cursor));
  const spanned = opensSpan(touching(cursor)) && isOther(cursor.tokens[start + 1], ":");
  const last = spanned ? sheetName(cursor.tokens[start + 2]) : null;
  const bang = start + (last === null ? 1 : 3);
  if (first === null || !isOther(cursor.tokens[bang], "!")) return null;
  cursor.at = bang + 1;
  return prefixOf(first, last);
}

/** The reference after a sheet prefix: a cell, a name, or a column or row waiting for its `:`. */
export function sheetedReference(cursor: FormulaCursor, sheet: SheetPrefix): FormulaNode {
  const token = touching(cursor);
  if (token?.kind !== "word" && token?.kind !== "number") throw new FormulaSyntaxError("no reference after !");
  cursor.at += 1;
  return token.kind === "word" ? wordNode(token.text, sheet) : { kind: "name", name: token.text, sheet };
}
