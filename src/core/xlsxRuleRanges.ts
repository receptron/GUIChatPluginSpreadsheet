// The ranges of a rule an opened worksheet holds (a conditional format's or data validation's `sqref`), and its
// formulas as each range reads them: Excel stores them for the first range's top-left cell, and a later range
// reads them moved by its distance from there, as a copied formula is. Pure.

import { isAreaOnExcelGrid } from "../engine/excelGrid";
import { referenceBounds } from "../engine/referenceArithmetic";
import { withReferencesOffset, type CellOffset } from "../engine/referenceShift";

/** The most ranges one rule's sqref is read for; Excel's own editor writes far fewer. */
export const MAX_RULE_RANGES = 64;

/** One range of a rule: as written for a sheet's spec (`B2:B9`, `C3`), and its distance from the first one's top-left. */
export interface RuleRange {
  range: string;
  offset: CellOffset;
}

/** The top-left cell of a range on Excel's grid (1-based), or null when it is none. */
function topLeftOf(range: string): { row: number; col: number } | null {
  const bounds = referenceBounds(range);
  if (bounds === null || bounds.sheetPrefix !== "" || !isAreaOnExcelGrid(bounds)) return null;
  return { row: Math.min(bounds.startRow, bounds.endRow), col: Math.min(bounds.startCol, bounds.endCol) };
}

// The first ranges of a sqref, one past those read so a longer one can be told; the rest of it is never split.
const LEADING_RANGES = new RegExp(`^\\s*(\\S+(?:\\s+\\S+){0,${MAX_RULE_RANGES}})`);

/** The ranges `sqref` writes, as far as one past `MAX_RULE_RANGES`. */
const leadingRanges = (sqref: string): string[] => LEADING_RANGES.exec(sqref)?.[1]?.split(/\s+/) ?? [];

/** Each range of `sqref` on Excel's grid, at most `MAX_RULE_RANGES`, with its offset from the first; [] when the first does not read. */
export function ruleRanges(sqref: string): RuleRange[] {
  const written = leadingRanges(sqref).slice(0, MAX_RULE_RANGES);
  const placed = written.map((range) => ({ range: range.replaceAll("$", ""), at: topLeftOf(range) }));
  const origin = placed[0]?.at;
  if (origin === undefined || origin === null) return [];
  return placed.flatMap(({ range, at }) => (at === null ? [] : [{ range, offset: { rows: at.row - origin.row, cols: at.col - origin.col } }]));
}

/** Whether `sqref` names more ranges than are read. */
export const rangesCut = (sqref: string): boolean => leadingRanges(sqref).length > MAX_RULE_RANGES;

/** `formula` (with `=`) as `range` reads it. */
export const formulaFor = (formula: string, { offset }: RuleRange): string =>
  offset.rows === 0 && offset.cols === 0 ? formula : `=${withReferencesOffset(formula.replace(/^=/, ""), offset)}`;
