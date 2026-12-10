// Excel's "formulas which omit cells in a region": a formula over a range in its own column (or row)
// that stops short of cells between the range and the formula holding typed numbers, as `=SUM(D2:D4)`
// in D8 with D5:D7 filled. A formula in between (a total above an average) is not data left out, and a
// range of one cell (`$A$2:A2` copied down) runs along the other axis. Pure.

import type { AuditCells } from "./auditCells";
import { areasOnSheet, type ReferencedArea } from "./formulaAreas";
import type { GridCell } from "./formulaPattern";

export interface OmittedCells {
  cell: GridCell;
  formula: string;
  /** The range the formula reads, and the range reaching the cells it leaves out. */
  read: ReferencedArea;
  reaching: ReferencedArea;
}

/** How many cells after `last`, up to the formula's own, hold typed numbers in an unbroken run. */
function numbersAfter(cells: AuditCells, last: number, stop: number, at: (index: number) => GridCell): number {
  const run = Array.from({ length: Math.max(0, stop - last - 1) }, (_, offset) => last + 1 + offset);
  const firstGap = run.findIndex((index) => cells.typedNumberAt(at(index)) === null);
  return firstGap < 0 ? run.length : firstGap;
}

/** The range grown to the numbers between it and the formula, when there are any; null otherwise. */
function reachingArea(cells: AuditCells, area: ReferencedArea, cell: GridCell): ReferencedArea | null {
  if (area.sheet !== null || area.single) return null;
  if (area.left === area.right && area.top < area.bottom && area.left === cell.col && area.bottom < cell.row) {
    const more = numbersAfter(cells, area.bottom, cell.row, (row) => ({ row, col: cell.col }));
    return more === 0 ? null : { ...area, bottom: area.bottom + more };
  }
  if (area.top === area.bottom && area.left < area.right && area.top === cell.row && area.right < cell.col) {
    const more = numbersAfter(cells, area.right, cell.col, (col) => ({ row: cell.row, col }));
    return more === 0 ? null : { ...area, right: area.right + more };
  }
  return null;
}

/** Every formula reading a range that stops short of numbers between it and the formula, first such range each. */
export function omittedCells(cells: AuditCells): OmittedCells[] {
  return cells.formulaCells.flatMap((cell) => {
    const formula = cells.formulaAt(cell);
    // Every range is written with a colon; most formulas have none and need no reading.
    if (formula === null || !formula.includes(":")) return [];
    const found = areasOnSheet(formula, cells.sheetName)
      .map((read) => ({ read, reaching: reachingArea(cells, read, cell) }))
      .find((each) => each.reaching !== null);
    return found?.reaching ? [{ cell, formula, read: found.read, reaching: found.reaching }] : [];
  });
}
