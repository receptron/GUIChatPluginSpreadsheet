// A sheet's conditional formats after rows or columns of one sheet are inserted or deleted, as Excel moves
// them: a rule's range on the changed sheet grows, shrinks or moves with its cells and the rule is gone when
// every cell of it is deleted; its formulas (`formula`, and `value` / `value2` written with `=`) have their
// references moved as a cell's are. A rule formula is written for the range's top-left cell, so when that
// cell is deleted it is first rewritten for the first cell that survives. Pure.

import { isRecord } from "../engine/guards";
import { withReferencesShifted, type FormulaHome, type SheetAxisChange } from "../engine/referenceShift";
import { readArea } from "./conditionalFormat";
import { movedInPlace, type Offset } from "./ruleFormula";

const FORMULA_KEYS = ["formula", "value", "value2"] as const;
const DELETED = "#REF!";
// A range's first row or column is all the re-anchoring reads, so any sheet height reads it.
const ANY_SHEET_ROWS = 1;

/** How far the rule's top-left cell moves to the first surviving cell when the change deletes it; none otherwise. */
function survivorOffset(range: string, change: SheetAxisChange): Offset {
  const area = readArea(range, ANY_SHEET_ROWS);
  if (area === null || change.kind !== "delete") return { rows: 0, cols: 0 };
  const first = (change.axis === "row" ? area.top : area.left) + 1;
  const blockEnd = change.at + change.count - 1;
  const distance = first >= change.at && first <= blockEnd ? blockEnd + 1 - first : 0;
  return change.axis === "row" ? { rows: distance, cols: 0 } : { rows: 0, cols: distance };
}

/** A rule's formula text moved; text not written as a formula, and a value that is no formula, kept as it is. */
function shiftedFormula(raw: unknown, key: (typeof FORMULA_KEYS)[number], offset: Offset, home: FormulaHome, change: SheetAxisChange): unknown {
  if (typeof raw !== "string") return raw;
  const written = raw.startsWith("=");
  if (!written && key !== "formula") return raw;
  const anchored = offset.rows === 0 && offset.cols === 0 ? `=${raw.replace(/^=/, "")}` : movedInPlace(raw, offset);
  const shifted = withReferencesShifted(anchored, home, change);
  return written ? shifted : shifted.slice(1);
}

/** The rule's range moved (it is on the rule's own sheet, so only the changed sheet's move); null when all its cells are deleted. */
function shiftedRange(range: unknown, home: FormulaHome, change: SheetAxisChange): unknown {
  if (typeof range !== "string") return range;
  const shifted = withReferencesShifted(`=${range}`, home, change).slice(1);
  return shifted !== range && shifted.endsWith(DELETED) ? null : shifted;
}

/** One rule after the change, in a list; an empty list when its range is gone. */
function shiftedRule(rule: unknown, home: FormulaHome, change: SheetAxisChange): unknown[] {
  if (!isRecord(rule)) return [rule];
  const range = shiftedRange(rule["range"], home, change);
  if (range === null) return [];
  const onChangedSheet = typeof rule["range"] === "string" && home.sheet === change.sheet;
  const offset = onChangedSheet ? survivorOffset(rule["range"], change) : { rows: 0, cols: 0 };
  const formulas = FORMULA_KEYS.filter((key) => key in rule).map((key) => [key, shiftedFormula(rule[key], key, offset, home, change)]);
  return [{ ...rule, ...Object.fromEntries(formulas), ...("range" in rule ? { range } : {}) }];
}

/** `raw` (a sheet's `conditionalFormats`, standing on `home.sheet`) after `change`; anything not a list kept as it is. */
export function shiftedConditionalFormats(raw: unknown, home: FormulaHome, change: SheetAxisChange): unknown {
  if (!Array.isArray(raw)) return raw;
  return raw.flatMap((rule) => shiftedRule(rule, home, change));
}
