// The formula a conditional format tests, as Excel reads it: written for the top-left cell of the rule's
// range, and for every other cell with its relative references moved by that cell's distance from the
// top-left (`=$C2>100` over A2:D20 reads `=$C3>100` in row 3). A cell-value or text rule is the formula
// Excel itself stores for it. Pure.

import { withReferencesOffsetOnto, type CellOffset } from "agentcalc/internal/referenceShift";
import { quotedSheetName } from "agentcalc/internal/sheetNameQuoting";
import type { RuleKind, RuleValue } from "./conditionalFormat";

/** `formula` moved by `offset`, each reference without a sheet put on `sheet`, so it reads the same from any sheet. */
export const movedFormula = (formula: string, offset: CellOffset, sheet: string): string =>
  `=${withReferencesOffsetOnto(formula.replace(/^=/, ""), offset, `${quotedSheetName(sheet)}!`)}`;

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
