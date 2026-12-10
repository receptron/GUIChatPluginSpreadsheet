// A plain grid as the formula audit reads a sheet, for its tests: a formula is text starting with `=`,
// a number is typed, anything else is text or blank.

import type { AuditCells } from "../../src/core/auditCells.ts";
import type { GridCell } from "../../src/core/formulaPattern.ts";

export type GridValue = string | number | null;

export function auditGrid(rows: readonly (readonly GridValue[])[]): AuditCells {
  const at = ({ row, col }: GridCell): GridValue => rows[row]?.[col] ?? null;
  const formulaAt = (cell: GridCell): string | null => {
    const value = at(cell);
    return typeof value === "string" && value.startsWith("=") ? value : null;
  };
  const formulaCells = rows.flatMap((row, rowIndex) => row.flatMap((_, col) => (formulaAt({ row: rowIndex, col }) === null ? [] : [{ row: rowIndex, col }])));
  return {
    sheetName: "S",
    formulaAt,
    typedNumberAt: (cell) => {
      const value = at(cell);
      return typeof value === "number" ? value : null;
    },
    isBlankAt: (cell) => at(cell) === null || at(cell) === "",
    formulaCells,
  };
}

/** A column of `formulas` written down column `col` from row 0, other columns blank. */
export const columnOf = (formulas: readonly GridValue[], col = 2): GridValue[][] =>
  formulas.map((formula) => [...Array.from({ length: col }, (): GridValue => null), formula]);
