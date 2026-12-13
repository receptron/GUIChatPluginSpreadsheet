// The formula audit of a calculated workbook, sheet by sheet, by Excel's error-checking rules: formulas
// inconsistent with their neighbours (and numbers overriding a pattern), formulas whose range omits the
// numbers next to it, and, when asked, formulas reading empty cells.

import type { AuditCells } from "./auditCells";
import { auditReview, type AuditReview } from "./auditReview";
import { emptyReferences, type EmptyReference } from "./emptyReferences";
import type { GridCell } from "./formulaPattern";
import { omittedCells, type OmittedCells } from "./omittedCells";
import { patternBreaks, type PatternBreak } from "./patternBreaks";
import { TEXT_FORMAT } from "agentcalc/internal/writtenEntry";
import { writtenNumber } from "agentcalc/internal/writtenNumber";
import type { SpreadsheetSheet } from "./types";
import { formulaIn, isBlankAt, sheetIndex, storedValue, type Workbook } from "./workbookCells";

export interface SheetAudit {
  sheet: string;
  breaks: PatternBreak[];
  omitted: OmittedCells[];
  /** Empty when the rule was not asked for: a sheet being built reads inputs not yet typed. */
  empty: EmptyReference[];
  /** Excel's other rules and the lists to review, only when the audit was asked for. */
  review?: AuditReview;
}

/** A workbook's sheets as written, and its calculation, made only when the empty-reference rule needs it. */
export interface AuditSource {
  sheets: SpreadsheetSheet[];
  calculated: () => Workbook;
}

const storedAt = (source: AuditSource, sheet: number, { row, col }: GridCell): unknown => source.sheets[sheet]?.data[row]?.[col];

function formulaCellsOf(source: AuditSource, sheet: number): GridCell[] {
  const rows = source.sheets[sheet]?.data ?? [];
  return rows.flatMap((row, rowIndex) =>
    (Array.isArray(row) ? row : []).flatMap((cell: unknown, col) => (formulaIn(cell) === null ? [] : [{ row: rowIndex, col }])),
  );
}

/** A number typed into a cell: written as one, or as text the cell enters as one (not in the Text format). */
function typedNumber(stored: unknown): number | null {
  const value = storedValue(stored);
  if (typeof value === "number") return value;
  const format = typeof stored === "object" && stored !== null && "f" in stored ? stored.f : undefined;
  if (typeof value !== "string" || formulaIn(stored) !== null || format === TEXT_FORMAT) return null;
  return writtenNumber(value)?.value ?? null;
}

/** What the audit's rules read of sheet `sheet`: formulas and typed numbers as written, blanks from the calculation. */
function auditCellsOf(source: AuditSource, sheet: number): AuditCells {
  const formulaAt = (cell: GridCell): string | null => formulaIn(storedAt(source, sheet, cell));
  const typedNumberAt = (cell: GridCell): number | null => typedNumber(storedAt(source, sheet, cell));
  return {
    sheetName: source.sheets[sheet]?.name ?? "",
    formulaAt,
    typedNumberAt,
    isBlankAt: (cell) => isBlankAt(source.calculated(), sheet, cell.row, cell.col),
    formulaCells: formulaCellsOf(source, sheet),
  };
}

/** Whether a cell on `name` (null for `sheet` itself) is blank; null for a sheet the workbook does not have. */
const blankOn =
  (source: AuditSource, sheet: number) =>
  (name: string | null, cell: GridCell): boolean | null => {
    const workbook = source.calculated();
    const index = name === null ? sheet : sheetIndex(workbook, name);
    return index < 0 ? null : isBlankAt(workbook, index, cell.row, cell.col);
  };

// Excel marks a cell with one error indicator, its first rule's: a cell an earlier rule names is not named again.
const notIn = <Finding extends { cell: GridCell }>(findings: Finding[], earlier: readonly { cell: GridCell }[]): Finding[] =>
  findings.filter(({ cell }) => !earlier.some((each) => each.cell.row === cell.row && each.cell.col === cell.col));

/** The audit of each of `sheets` (indices), the empty-reference rule only `withEmpty`. */
export function formulaAudit(source: AuditSource, sheets: readonly number[], withEmpty: boolean): SheetAudit[] {
  return sheets.map((sheet) => {
    const cells = auditCellsOf(source, sheet);
    const breaks = patternBreaks(cells);
    const omitted = notIn(omittedCells(cells), breaks);
    const empty = withEmpty ? notIn(emptyReferences(cells, blankOn(source, sheet)), [...breaks, ...omitted]) : [];
    const named = [...breaks, ...omitted, ...empty].map(({ cell }) => cell);
    const review = withEmpty ? { review: auditReview(cells, source.sheets, sheet, named) } : {};
    return { sheet: source.sheets[sheet]?.name ?? "", breaks, omitted, empty, ...review };
  });
}
