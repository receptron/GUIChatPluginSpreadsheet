// The array formulas (Ctrl+Shift+Enter) a sheet is written to Excel with: each recorded range whose top-left
// cell holds a formula that filled exactly that range, so Excel reads it as the array formula the engine
// answered. A range something else blocked (a written value, another table) is written as a dynamic-array formula. Pure.

import { arrayFormulaRanges, arrayRangeText, type ArrayFormulaRange } from "agentcalc/internal/arrayFormulaRanges";
import type { SpillArea } from "agentcalc/internal/spillAreas";
import { formulaIn } from "../core/workbookCells";

/** Whether the formula at `range`'s top-left cell filled the range: one cell always does; a larger range, when the
 *  calculation spilled from that cell across exactly it. */
function wasFilled({ row, col, rows, columns }: ArrayFormulaRange, spills: readonly SpillArea[]): boolean {
  if (rows === 1 && columns === 1) return true;
  const area = spills.find(({ anchor }) => anchor.row === row && anchor.col === col)?.area;
  return area !== undefined && area.top === row && area.left === col && area.bottom === row + rows - 1 && area.right === col + columns - 1;
}

/** Each array formula written as one, by its top-left cell's `row,col` key, with its range as Excel writes it. */
export function writtenArrayRanges(stored: readonly (readonly unknown[])[], arrayFormulas: unknown, spills: readonly SpillArea[]): ReadonlyMap<string, string> {
  const written = [...arrayFormulaRanges(arrayFormulas)].filter(([, range]) => formulaIn(stored[range.row]?.[range.col]) !== null && wasFilled(range, spills));
  return new Map(written.map(([key, range]) => [key, arrayRangeText(range)]));
}
