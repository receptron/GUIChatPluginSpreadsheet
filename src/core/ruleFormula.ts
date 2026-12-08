// The formula a conditional format tests, as Excel reads it: written for the top-left cell of the rule's
// range, and for every other cell with its relative references moved by that cell's distance from the
// top-left (`=$C2>100` over A2:D20 reads `=$C3>100` in row 3). A cell-value or text rule is the formula
// Excel itself stores for it. Pure.

import { formulaTokens, type FormulaToken } from "../engine/formulaTokens";
import { columnToIndex, indexToColumn } from "../engine/parser";
import { quotedSheetName } from "../engine/sheetNameQuoting";
import { EXCEL_COLUMNS, EXCEL_ROWS } from "../engine/excelGrid";
import type { RuleKind, RuleValue } from "./conditionalFormat";

export interface Offset {
  rows: number;
  cols: number;
}

const CELL = /^(\$?)([A-Z]{1,3})(\$?)(\d+)$/i;
const COLUMN = /^(\$?)([A-Z]{1,3})$/i;
const ROW = /^(\$?)(\d+)$/;
const REF_ERROR = "#REF!";

const isOther = (token: FormulaToken | undefined, text: string): boolean => token?.kind === "other" && token.text === text;

/** A column moved by `cols` unless pinned with `$`; null past Excel's grid. */
function movedColumn(pin: string, letters: string, cols: number): string | null {
  const index = columnToIndex(letters.toUpperCase()) + (pin === "$" ? 0 : cols);
  return index < 0 || index >= EXCEL_COLUMNS ? null : `${pin}${indexToColumn(index)}`;
}

/** A row moved by `rows` unless pinned with `$`; null past Excel's grid. */
function movedRow(pin: string, digits: string, rows: number): string | null {
  const row = Number(digits) + (pin === "$" ? 0 : rows);
  return row < 1 || row > EXCEL_ROWS ? null : `${pin}${row}`;
}

/** Which part of a reference `tokens[index]` is: a cell, a column or row of a whole-column or -row range, or none. */
function referencePart(tokens: readonly FormulaToken[], index: number): "cell" | "column" | "row" | null {
  const token = tokens[index];
  if (token === undefined || isOther(tokens[index + 1], "(") || isOther(tokens[index + 1], "!")) return null;
  if (token.kind === "word" && CELL.test(token.text)) return "cell";
  const partner = isOther(tokens[index + 1], ":") ? tokens[index + 2] : isOther(tokens[index - 1], ":") ? tokens[index - 2] : undefined;
  // `Jan:Mar!A1` names sheets, not columns.
  if (partner === undefined || isOther(tokens[index + 3], "!")) return null;
  if (token.kind === "word" && COLUMN.test(token.text) && COLUMN.test(partner.text)) return "column";
  return ROW.test(token.text) && ROW.test(partner.text) ? "row" : null;
}

/** The reference part moved by `offset`; null past Excel's grid. */
function movedPart(text: string, part: "cell" | "column" | "row", offset: Offset): string | null {
  if (part === "column") {
    const [, pin = "", letters = ""] = COLUMN.exec(text) ?? [];
    return movedColumn(pin, letters, offset.cols);
  }
  if (part === "row") {
    const [, pin = "", digits = ""] = ROW.exec(text) ?? [];
    return movedRow(pin, digits, offset.rows);
  }
  const [, colPin = "", letters = "", rowPin = "", digits = ""] = CELL.exec(text) ?? [];
  const column = movedColumn(colPin, letters, offset.cols);
  const row = movedRow(rowPin, digits, offset.rows);
  return column === null || row === null ? null : `${column}${row}`;
}

const BRACKET_DEPTH: Readonly<Record<string, number>> = { "[": 1, "]": -1 };

/** How deep in square brackets each token stands, its own bracket counted. */
function bracketDepths(tokens: readonly FormulaToken[]): number[] {
  const depths: number[] = [];
  tokens.reduce((depth, token) => {
    const next = depth + (token.kind === "other" ? (BRACKET_DEPTH[token.text] ?? 0) : 0);
    depths.push(next);
    return next;
  }, 0);
  return depths;
}

/** `formula` moved by `offset`, `prefix` written before each reference that starts without a sheet. Text in square
 *  brackets (a table's column, `Table1[A1]`) is a name, not a reference, and is left alone. */
function movedWithPrefix(formula: string, offset: Offset, prefix: string): string {
  const tokens = formulaTokens(formula.replace(/^=/, ""));
  const depths = bracketDepths(tokens);
  const pieces = tokens.map((token, index) => {
    const part = (depths[index] ?? 0) > 0 ? null : referencePart(tokens, index);
    if (part === null) return token.text;
    const moved = movedPart(token.text, part, offset);
    if (moved === null) return REF_ERROR;
    const startsReference = !isOther(tokens[index - 1], "!") && !isOther(tokens[index - 1], ":");
    return startsReference ? `${prefix}${moved}` : moved;
  });
  return `=${pieces.join("")}`;
}

/** `formula` moved by `offset`, each reference without a sheet put on `sheet`, so it reads the same from any sheet. */
export const movedFormula = (formula: string, offset: Offset, sheet: string): string => movedWithPrefix(formula, offset, `${quotedSheetName(sheet)}!`);

/** `formula` moved by `offset` on the sheet it is written on: its references keep their sheets as written. */
export const movedInPlace = (formula: string, offset: Offset): string => movedWithPrefix(formula, offset, "");

const quoted = (text: string): string => `"${text.replaceAll('"', '""')}"`;

/** A rule value inside a formula: a number as written, text quoted, a formula (`=$B$1`) in brackets. */
export function valueText(value: RuleValue): string {
  if (typeof value === "number") return String(value);
  return value.startsWith("=") ? `(${value.slice(1)})` : quoted(value);
}

const COMPARISON_TEXT: Readonly<Record<string, string>> = { ">": ">", ">=": ">=", "<": "<", "<=": "<=", "=": "=", "<>": "<>" };

/** `ref` lying between two values, in either order, as Excel's "between" reads them. */
const betweenText = (ref: string, low: string, high: string): string => `OR(AND(${ref}>=${low},${ref}<=${high}),AND(${ref}>=${high},${ref}<=${low}))`;

/** The formula a rule tests, written for its top-left cell `ref`; null for a rule that tests the whole range. */
export function ruleFormulaOf(kind: RuleKind, ref: string): string | null {
  if (kind.type === "formula") return kind.formula;
  if (kind.type === "containsText") return `=NOT(ISERROR(SEARCH(${quoted(kind.text)},${ref})))`;
  if (kind.type !== "cellValue") return null;
  const value = valueText(kind.value);
  const operator = COMPARISON_TEXT[kind.operator];
  if (operator !== undefined) return `=${ref}${operator}${value}`;
  const between = betweenText(ref, value, valueText(kind.value2 ?? kind.value));
  return kind.operator === "between" ? `=${between}` : `=NOT(${between})`;
}
