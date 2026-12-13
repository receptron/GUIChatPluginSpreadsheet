// A worksheet's merged cells as SheetJS reads them from <mergeCells> (`!merges`), turned into the A1 ranges a
// sheet's `merges` holds (mergedCells.ts). Pure.

import { isRecord } from "agentcalc/internal/guards";
import { EXCEL_COLUMNS, EXCEL_ROWS } from "agentcalc/internal/excelGrid";
import { blockText, type MergeBlock } from "./mergedCells";

interface CellPlace {
  row: number;
  col: number;
}

const isIndex = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0;

/** A range end `{ r, c }`, or null for anything else. */
function placeOf(end: unknown): CellPlace | null {
  if (!isRecord(end) || !isIndex(end["r"]) || !isIndex(end["c"])) return null;
  return { row: end["r"], col: end["c"] };
}

/** The block a stored `{ s, e }` range spans, its ends read in either order; null for anything else. */
function storedBlock(range: unknown): MergeBlock | null {
  const [start, end] = isRecord(range) ? [placeOf(range["s"]), placeOf(range["e"])] : [null, null];
  if (start === null || end === null) return null;
  return { top: Math.min(start.row, end.row), bottom: Math.max(start.row, end.row), left: Math.min(start.col, end.col), right: Math.max(start.col, end.col) };
}

/** Whether `block` is one a sheet keeps: more than one cell, on Excel's grid, starting above `rowLimit`. */
const isKept = (block: MergeBlock, rowLimit: number): boolean =>
  (block.top !== block.bottom || block.left !== block.right) && block.bottom < EXCEL_ROWS && block.right < EXCEL_COLUMNS && block.top < rowLimit;

/** The merges a worksheet's stored `!merges` make, as A1 ranges in the file's order. Entries that are not ranges,
 *  one-cell ranges, ranges off the grid, and blocks starting at or below `rowLimit` (rows a cut sheet left out)
 *  are skipped; overlaps are kept for the sheet's own merge rule to refuse. */
export function importedMerges(stored: unknown, rowLimit: number): string[] {
  if (!Array.isArray(stored)) return [];
  return stored.flatMap((range) => {
    const block = storedBlock(range);
    return block !== null && isKept(block, rowLimit) ? [blockText(block)] : [];
  });
}
