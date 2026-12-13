// The ranges of a rule an opened worksheet holds (a conditional format's or data validation's `sqref`), and its
// formulas as each range reads them: stored for the top-left cell of the box around every range, each range reads
// them moved by its distance from there, as a copied formula is. Pure.

import { isAreaOnExcelGrid } from "agentcalc/internal/excelGrid";
import { referenceBounds } from "agentcalc/internal/referenceArithmetic";
import { withReferencesOffset, type CellOffset } from "agentcalc/internal/referenceShift";

/** The most ranges one rule's sqref is read for; Excel's own editor writes far fewer. */
export const MAX_RULE_RANGES = 64;

/** One range of a rule: as written for a sheet's spec (`B2:B9`, `C3`), and its distance from the cell its formulas are stored for. */
export interface RuleRange {
  range: string;
  offset: CellOffset;
}

interface GridCell {
  row: number;
  col: number;
}

/** The cell the formulas are stored for: the top-left of the box around every range (LibreOffice agrees when it is a range's own). */
const boxCorner = (cells: readonly GridCell[]): GridCell => ({ row: Math.min(...cells.map(({ row }) => row)), col: Math.min(...cells.map(({ col }) => col)) });

/** The cell LibreOffice reads them from: the leftmost range's top-left, the topmost of those that tie. */
const leftmostStart = (cells: readonly GridCell[]): GridCell =>
  cells.reduce((best, cell) => (cell.col < best.col || (cell.col === best.col && cell.row < best.row) ? cell : best));

/** Why a rule is not kept when its formulas read differently from those two cells, which a file does not settle. */
export const ORIGIN_UNSETTLED_REASON = "its ranges share no top-left cell, and its formulas read differently from each cell they may be stored for";

/** The top-left cell of a range on Excel's grid (1-based), or null when it is none. */
function topLeftOf(range: string): GridCell | null {
  const bounds = referenceBounds(range);
  if (bounds === null || bounds.sheetPrefix !== "" || !isAreaOnExcelGrid(bounds)) return null;
  return { row: Math.min(bounds.startRow, bounds.endRow), col: Math.min(bounds.startCol, bounds.endCol) };
}

// The first ranges of a sqref, one past those read so a longer one can be told; the rest of it is never split.
const LEADING_RANGES = new RegExp(`^\\s*(\\S+(?:\\s+\\S+){0,${MAX_RULE_RANGES}})`);

/** The ranges `sqref` writes, as far as one past `MAX_RULE_RANGES`. */
const leadingRanges = (sqref: string): string[] => LEADING_RANGES.exec(sqref)?.[1]?.split(/\s+/) ?? [];

/** Each range of `sqref` on Excel's grid, at most `MAX_RULE_RANGES`, with its offset from `originOf` its ranges; [] when any of them does not read. */
export function ruleRanges(sqref: string, originOf: (cells: readonly GridCell[]) => GridCell = boxCorner): RuleRange[] {
  const written = leadingRanges(sqref).slice(0, MAX_RULE_RANGES);
  const placed = written.flatMap((range) => {
    const at = topLeftOf(range);
    return at === null ? [] : [{ range: range.replaceAll("$", ""), at }];
  });
  if (placed.length === 0 || placed.length < written.length) return [];
  const origin = originOf(placed.map(({ at }) => at));
  return placed.map(({ range, at }) => ({ range, offset: { rows: at.row - origin.row, cols: at.col - origin.col } }));
}

/** Whether `place` gives the same rules from the box's corner as from LibreOffice's cell, so the file settles them. */
export const originsAgree = (sqref: string, place: (ranges: readonly RuleRange[]) => unknown): boolean =>
  JSON.stringify(place(ruleRanges(sqref))) === JSON.stringify(place(ruleRanges(sqref, leftmostStart)));

/** Whether `sqref` names more ranges than are read. */
export const rangesCut = (sqref: string): boolean => leadingRanges(sqref).length > MAX_RULE_RANGES;

/** `formula` (with `=`) as `range` reads it. */
export const formulaFor = (formula: string, { offset }: RuleRange): string =>
  offset.rows === 0 && offset.cols === 0 ? formula : `=${withReferencesOffset(formula.replace(/^=/, ""), offset)}`;
