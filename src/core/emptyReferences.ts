// Excel's "formulas referring to empty cells": a formula whose reference to one cell finds nothing
// there, which reads as 0 or "" and quietly changes a result. Ranges are left out: a column summed
// with blanks in it is ordinary. A sheet being built reads inputs not yet typed, so this is reported
// only when asked for. Pure.

import type { AuditCells } from "./auditCells";
import { referencedAreas } from "./formulaAreas";
import type { GridCell } from "./formulaPattern";

export interface EmptyReference {
  cell: GridCell;
  formula: string;
  /** The empty cells it reads, on its own sheet or the sheet named. */
  empty: { sheet: string | null; cell: GridCell }[];
}

/** Whether the cell on `sheet` (null for the formula's own) is blank; null when the sheet is unknown. */
export type BlankOnSheet = (sheet: string | null, cell: GridCell) => boolean | null;

/** Every formula reading one cell, or more, with nothing in it. */
export function emptyReferences(cells: AuditCells, blankOn: BlankOnSheet): EmptyReference[] {
  return cells.formulaCells.flatMap((cell) => {
    const formula = cells.formulaAt(cell);
    if (formula === null) return [];
    const empty = referencedAreas(formula)
      .filter((area) => area.single && blankOn(area.sheet, { row: area.top, col: area.left }) === true)
      .map((area) => ({ sheet: area.sheet, cell: { row: area.top, col: area.left } }));
    return empty.length === 0 ? [] : [{ cell, formula, empty }];
  });
}
