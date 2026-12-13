/**
 * Formulas written into an Excel file that carries their tables: each structured reference to a written table kept in
 * Excel's stored spelling (structuredReferenceSpelling.ts). The rest of the formula goes through the same grammar check
 * as any other (xlsxFormula.ts), each kept reference standing in it as a name the formula does not hold. Pure.
 */

import { withStructuredReferences, type FormulaCell, type ReferenceWriter } from "agentcalc/internal/structuredReferences";
import { storedStructuredReference } from "agentcalc/internal/structuredReferenceSpelling";
import { storedValue } from "agentcalc/internal/bareCells";
import type { Table } from "agentcalc/internal/tables";
import { EXCEL_MAX_FORMULA_LENGTH, excelStoredFormula } from "./xlsxFormula";
import type { LambdaArities } from "./excelFormulaAllowlist";

const PLACEHOLDER_STEM = "_XLTABLEREF";

/** A stem no part of `text` holds, so a name built on it cannot be anything the formula writes. */
function freeStem(text: string): string {
  const upper = text.toUpperCase();
  const stem = { value: PLACEHOLDER_STEM };
  while (upper.includes(stem.value)) stem.value = `_${stem.value}`;
  return stem.value;
}

const placeholder = (stem: string, index: number): string => `${stem}${index}_`;

const NO_NAMES: ReadonlySet<string> = new Set();

/** The formula `body` (without its `=`), written in `cell`, as an Excel file stores it with each structured reference to
 *  one of the `written` tables (upper-case names) kept, and the file's `definedNames` its sheet sees (xlsxNames.ts); null
 *  when it keeps none or Excel would not read it so. */
export function excelStoredFormulaWithTables(
  body: string,
  tables: ReadonlyMap<string, Table>,
  written: ReadonlySet<string>,
  cell: FormulaCell,
  { definedNames = NO_NAMES, lambdaArities }: WrittenNameSets = {},
): string | null {
  const stem = freeStem(body);
  const spellings: string[] = [];
  const keep: ReferenceWriter = (table, specifier, resolved) => {
    if (resolved.startsWith("#") || !written.has(table.name.toUpperCase())) return resolved;
    spellings.push(storedStructuredReference(table, specifier));
    return placeholder(stem, spellings.length - 1);
  };
  const marked = withStructuredReferences(body, tables, cell, keep);
  if (spellings.length === 0) return null;
  const names = new Set([...definedNames, ...spellings.map((_, index) => placeholder(stem, index))]);
  const stored = excelStoredFormula(`=${marked}`, { definedNames: names, lambdaArities });
  const restored = stored?.replace(new RegExp(`${stem}(\\d+)_`, "gu"), (_, index: string) => spellings[Number(index)] ?? "");
  return restored !== undefined && restored.length <= EXCEL_MAX_FORMULA_LENGTH ? restored : null;
}

/** The defined names a sheet's formulas see in the file (xlsxNames.ts), and those of them that are LAMBDAs. */
interface WrittenNameSets {
  definedNames?: ReadonlySet<string>;
  lambdaArities?: LambdaArities;
}

/** What a sheet's formulas are written with: the workbook's tables, the upper-case names of those written, and the defined names the sheet sees. */
export interface TableFormulaContext extends WrittenNameSets {
  tables: ReadonlyMap<string, Table>;
  written: ReadonlySet<string>;
}

/** Each formula of `cells` (a sheet's cells on `sheet`) that keeps a structured reference to a written table, by `row,col`. */
export function keptTableFormulas(
  cells: readonly (readonly unknown[])[],
  sheet: string,
  { tables, written, definedNames, lambdaArities }: TableFormulaContext,
): ReadonlyMap<string, string> {
  const kept = new Map<string, string>();
  if (written.size === 0) return kept;
  cells.forEach((row, rowIndex) =>
    row.forEach((cell, col) => {
      const v = storedValue(cell);
      const stored =
        typeof v === "string" && v.startsWith("=")
          ? excelStoredFormulaWithTables(v.slice(1), tables, written, { sheet, row: rowIndex, col }, { definedNames, lambdaArities })
          : null;
      if (stored !== null) kept.set(`${rowIndex},${col}`, stored);
    }),
  );
  return kept;
}
