// A sheet's conditional formats after rows or columns of one sheet are inserted or deleted, as Excel moves
// them: a rule's range on the changed sheet grows, shrinks or moves with its cells and the rule is gone when
// every cell of it is deleted; its formulas (`formula`, and `value` / `value2` written with `=`) have their
// references moved as a cell's are. A rule formula is written for the range's top-left cell, so when that
// cell is deleted it is first rewritten for the first cell that survives. Pure.

import { isRecord } from "agentcalc/internal/guards";
import { withReferencesOffset, withReferencesShifted, type CellOffset, type FormulaHome, type SheetAxisChange } from "agentcalc/internal/referenceShift";
import { formulaTokens } from "agentcalc/internal/formulaTokens";
import { referenceAt } from "agentcalc/internal/formulaReferenceSpans";
import { FORMULA_KEYS, rewrittenFormula, type FormulaKey } from "./conditionalFormatRewrite";

const DELETED = "#REF!";
// A whole column starts at row 1, a whole row at column 1: where Excel anchors its rule formula.
const GRID_START = 1;

/** The first row or column a range covers (of its first area, where Excel anchors the formula); null when it is no reference. */
function firstIndex(range: string, axis: SheetAxisChange["axis"]): number | null {
  const reference = referenceAt(formulaTokens(range.trim()), 0);
  if (reference === null) return null;
  const ends = reference.end === null ? [reference.start] : [reference.start, reference.end];
  const indexes = ends.flatMap(({ atom }) => (axis === "row" ? atom.row : atom.column)?.index ?? []);
  return indexes.length === 0 ? GRID_START : Math.min(...indexes);
}

/** How far the rule's top-left cell moves to the first surviving cell when the change deletes it; none otherwise. */
function survivorOffset(range: unknown, home: FormulaHome, change: SheetAxisChange): CellOffset {
  const first = typeof range === "string" ? firstIndex(range, change.axis) : null;
  if (first === null || change.kind !== "delete" || home.sheet !== change.sheet) return { rows: 0, cols: 0 };
  const blockEnd = change.at + change.count - 1;
  const distance = first >= change.at && first <= blockEnd ? blockEnd + 1 - first : 0;
  return change.axis === "row" ? { rows: distance, cols: 0 } : { rows: 0, cols: distance };
}

/** A rule's formula text moved; text not written as a formula, and a value that is no formula, kept as it is. */
const shiftedFormula = (raw: unknown, key: FormulaKey, offset: CellOffset, home: FormulaHome, change: SheetAxisChange): unknown =>
  rewrittenFormula(raw, key, (formula) => withReferencesShifted(withReferencesOffset(formula, offset), home, change));

/** The rule's range moved (it is on the rule's own sheet, so only the changed sheet's move); null when all its cells are deleted. */
export function shiftedRange(range: unknown, home: FormulaHome, change: SheetAxisChange): unknown {
  if (typeof range !== "string") return range;
  const shifted = withReferencesShifted(`=${range}`, home, change).slice(1);
  return shifted !== range && shifted.trim().endsWith(DELETED) ? null : shifted;
}

/** One rule after the change, in a list; an empty list when its range is gone. An entry that is not an object is kept. */
function shiftedRule(rule: unknown, home: FormulaHome, change: SheetAxisChange, keys: readonly FormulaKey[]): unknown[] {
  if (!isRecord(rule)) return [rule];
  const range = shiftedRange(rule["range"], home, change);
  if (range === null) return [];
  const offset = survivorOffset(rule["range"], home, change);
  const formulas = keys.filter((key) => key in rule).map((key) => [key, shiftedFormula(rule[key], key, offset, home, change)]);
  return [{ ...rule, ...Object.fromEntries(formulas), ...("range" in rule ? { range } : {}) }];
}

/** `raw` (a sheet's `conditionalFormats`, or with `keys` its `validations`, standing on `home.sheet`) after `change`; anything not a list kept as it is. */
export function shiftedConditionalFormats(raw: unknown, home: FormulaHome, change: SheetAxisChange, keys: readonly FormulaKey[] = FORMULA_KEYS): unknown {
  if (!Array.isArray(raw)) return raw;
  return raw.flatMap((rule) => shiftedRule(rule, home, change, keys));
}
