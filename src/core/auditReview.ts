// What an asked-for audit adds to Excel's three pattern rules: Excel's rules for unlocked formula cells,
// calculated-column exceptions in tables and text dates with two-digit years, then two lists to review,
// volatile calls and constants written into a run of formulas. A cell an earlier Excel rule names is not
// named again by a later one, as Excel shows one indicator; the review lists name every cell they find.

import type { AuditCells } from "./auditCells";
import { calculatedColumnExceptions, type ColumnException } from "./calculatedColumns";
import type { GridCell } from "./formulaPattern";
import { patternConstants, type PatternConstant } from "./patternConstants";
import { protectionOf } from "./sheetProtection";
import { isTwoDigitYearDate } from "./textDates";
import { tableSetOf } from "agentcalc/internal/tables";
import { TEXT_FORMAT } from "agentcalc/internal/writtenEntry";
import { sameSheetName } from "agentcalc/internal/sheetNames";
import { unlockedFormulaCells } from "./unlockedFormulas";
import { volatileCalls } from "./volatileCalls";
import type { SpreadsheetSheet } from "./types";

export interface AuditReview {
  unlocked: GridCell[];
  tableExceptions: ColumnException[];
  textDates: { cell: GridCell; text: string }[];
  volatile: { cell: GridCell; names: string[] }[];
  constants: PatternConstant[];
}

/** Each cell of the sheet kept as text in the Text format whose text reads as a date with a two-digit year. */
function textDatesOf(sheet: SpreadsheetSheet | undefined): AuditReview["textDates"] {
  return (sheet?.data ?? []).flatMap((row, rowIndex) =>
    (Array.isArray(row) ? row : []).flatMap((stored: unknown, col) => {
      const isText = typeof stored === "object" && stored !== null && "f" in stored && stored.f === TEXT_FORMAT && "v" in stored;
      const text = isText ? stored.v : null;
      return typeof text === "string" && isTwoDigitYearDate(text) ? [{ cell: { row: rowIndex, col }, text }] : [];
    }),
  );
}

/** The calculated-column exceptions of the tables on `sheets[index]`. */
function tableExceptionsOf(cells: AuditCells, sheets: readonly SpreadsheetSheet[], index: number): ColumnException[] {
  const name = sheets[index]?.name ?? "";
  const tables = [...tableSetOf(sheets).tables.values()].filter((table) => sameSheetName(table.sheet, name));
  return tables.flatMap((table) => calculatedColumnExceptions(cells, table));
}

const cellName = ({ row, col }: GridCell): string => `${row},${col}`;

/** Whether a cell is not among `earlier`. */
function notNamed(earlier: readonly GridCell[]): (cell: GridCell) => boolean {
  const named = new Set(earlier.map(cellName));
  return (cell) => !named.has(cellName(cell));
}

/** The review of `sheets[index]`, its cells as the audit reads them, leaving out the cells in `earlier`. */
export function auditReview(cells: AuditCells, sheets: readonly SpreadsheetSheet[], index: number, earlier: readonly GridCell[]): AuditReview {
  const tableExceptions = tableExceptionsOf(cells, sheets, index).filter((found) => notNamed(earlier)(found.cell));
  const afterTables = [...earlier, ...tableExceptions.map((found) => found.cell)];
  const textDates = textDatesOf(sheets[index]).filter((found) => notNamed(afterTables)(found.cell));
  const afterDates = [...afterTables, ...textDates.map((found) => found.cell)];
  const unlocked = unlockedFormulaCells(cells.formulaCells, protectionOf(sheets[index])?.unlocked ?? null).filter(notNamed(afterDates));
  const volatile = cells.formulaCells.flatMap((cell) => {
    const names = volatileCalls(cells.formulaAt(cell) ?? "");
    return names.length === 0 ? [] : [{ cell, names }];
  });
  return { unlocked, tableExceptions, textDates, volatile, constants: patternConstants(cells) };
}
