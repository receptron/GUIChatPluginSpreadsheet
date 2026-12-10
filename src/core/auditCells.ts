// What the formula audit reads of one sheet: the formula and typed number of each cell, and whether it
// is blank, so its rules stay pure and testable on a plain grid.

import type { GridCell } from "./formulaPattern";

export interface AuditCells {
  /** The sheet's name, so a reference that names its own sheet (`S!C1` on S) reads as its own. */
  sheetName: string;
  /** The formula written in the cell, `=` kept, or null. */
  formulaAt: (cell: GridCell) => string | null;
  /** The number typed into the cell (not a formula), or null. */
  typedNumberAt: (cell: GridCell) => number | null;
  /** Whether nothing is written in the cell and nothing spills into it. */
  isBlankAt: (cell: GridCell) => boolean;
  /** Every formula cell, in reading order. */
  formulaCells: readonly GridCell[];
}
