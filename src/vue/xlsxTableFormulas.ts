/**
 * Formulas written into an Excel file that carries their tables: each structured reference to a written table kept in
 * Excel's stored spelling (structuredReferenceSpelling.ts). The rest of the formula goes through the same grammar check
 * as any other (xlsxFormula.ts), each kept reference standing in it as a name the formula does not hold. Pure.
 */

import { withStructuredReferences, type FormulaCell, type ReferenceWriter } from "../engine/structuredReferences";
import { storedStructuredReference } from "../engine/structuredReferenceSpelling";
import { storedValue } from "../engine/bareCells";
import type { Table } from "../engine/tables";
import { EXCEL_MAX_FORMULA_LENGTH, excelStoredFormula } from "./xlsxFormula";

const PLACEHOLDER_STEM = "_XLTABLEREF";

/** A stem no part of `text` holds, so a name built on it cannot be anything the formula writes. */
function freeStem(text: string): string {
  const upper = text.toUpperCase();
  const stem = { value: PLACEHOLDER_STEM };
  while (upper.includes(stem.value)) stem.value = `_${stem.value}`;
  return stem.value;
}

const placeholder = (stem: string, index: number): string => `${stem}${index}_`;

/** The formula `body` (without its `=`), written in `cell`, as an Excel file stores it with each structured reference to
 *  one of the `written` tables (upper-case names) kept; null when it keeps none or Excel would not read it so. */
export function excelStoredFormulaWithTables(body: string, tables: ReadonlyMap<string, Table>, written: ReadonlySet<string>, cell: FormulaCell): string | null {
  const stem = freeStem(body);
  const spellings: string[] = [];
  const keep: ReferenceWriter = (table, specifier, resolved) => {
    if (resolved.startsWith("#") || !written.has(table.name.toUpperCase())) return resolved;
    spellings.push(storedStructuredReference(table, specifier));
    return placeholder(stem, spellings.length - 1);
  };
  const marked = withStructuredReferences(body, tables, cell, keep);
  if (spellings.length === 0) return null;
  const stored = excelStoredFormula(`=${marked}`, new Set(spellings.map((_, index) => placeholder(stem, index))));
  const restored = stored?.replace(new RegExp(`${stem}(\\d+)_`, "gu"), (_, index: string) => spellings[Number(index)] ?? "");
  return restored !== undefined && restored.length <= EXCEL_MAX_FORMULA_LENGTH ? restored : null;
}

/** Each formula of `cells` (a sheet's cells on `sheet`) that keeps a structured reference to a written table, by `row,col`. */
export function keptTableFormulas(
  cells: readonly (readonly unknown[])[],
  sheet: string,
  tables: ReadonlyMap<string, Table>,
  written: ReadonlySet<string>,
): ReadonlyMap<string, string> {
  const kept = new Map<string, string>();
  if (written.size === 0) return kept;
  cells.forEach((row, rowIndex) =>
    row.forEach((cell, col) => {
      const v = storedValue(cell);
      const stored =
        typeof v === "string" && v.startsWith("=") ? excelStoredFormulaWithTables(v.slice(1), tables, written, { sheet, row: rowIndex, col }) : null;
      if (stored !== null) kept.set(`${rowIndex},${col}`, stored);
    }),
  );
  return kept;
}
