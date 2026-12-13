// The choices a list rule offers in the editor's dropdown: its values as written, or the values its source
// range calculates to (read by the engine, so a source on another sheet or filled by formulas works),
// blanks and errors left out and each choice once, in the order they first appear.

import { isSpreadsheetErrorValue } from "agentcalc/internal/spreadsheet-errors";
import type { DataValidation, ListItem } from "./dataValidation";
import { movedFormula } from "./ruleFormula";
import { formulaSheet, type RuleSheets, type SheetCalculation } from "./ruleTests";

const isChoice = (value: unknown): value is ListItem =>
  (typeof value === "number" && Number.isFinite(value)) || (typeof value === "string" && value !== "" && !isSpreadsheetErrorValue(value));

/** Each item once: texts compared without case, as the rule compares them. */
function distinct(items: readonly ListItem[]): ListItem[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = typeof item === "number" ? `n${item}` : `t${item.toLowerCase()}`;
    return seen.has(key) ? false : Boolean(seen.add(key));
  });
}

/**
 * A list rule's choices at `place`; none for any other rule. A source with relative references is read for
 * that cell, as Excel reads it and as the rule checks it there.
 */
export function listChoices(rule: DataValidation, place: { row: number; col: number }, from: RuleSheets, calculate: SheetCalculation): ListItem[] {
  if (rule.type !== "list") return [];
  if (!("source" in rule)) return distinct(rule.values);
  const offset = { rows: place.row - rule.area.top, cols: place.col - rule.area.left };
  // A blank in the range would spill as 0, so it is read as empty text, which is no choice.
  const formula = movedFormula(`=IF(ISBLANK(${rule.source}),"",${rule.source})`, offset, from.sheetName);
  const sheet = formulaSheet(formula, { top: 0, left: 0 }, [{ row: 0, col: 0 }], from, 0);
  const spilled = calculate(sheet, [...from.sheets, sheet]);
  return distinct(spilled.flatMap((row) => row.filter(isChoice)));
}
