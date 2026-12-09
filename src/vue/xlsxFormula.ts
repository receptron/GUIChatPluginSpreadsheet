/**
 * A formula as an Excel file stores it, or null when Excel would not read it as this engine does: parsed
 * with Excel's grammar, kept only when every node is on the allowlist, and written back in Excel's spelling.
 */

import { isExcelSafe } from "./excelFormulaAllowlist";
import { parseExcelFormula } from "./excelFormulaParser";
import { printExcelFormula } from "./excelFormulaPrinter";
import { withReferencesAbsolute } from "./excelAbsoluteReferences";
import { readsEverySpan } from "../engine/threeDReferences";
import { importedFormula } from "../core/xlsxFormulaImport";

// Excel's specification limit on the characters of a formula.
export const EXCEL_MAX_FORMULA_LENGTH = 8192;

/** How a formula is written: the defined names the file holds for its sheet (upper-case), and whether its references are made absolute. */
export interface StoredFormulaOptions {
  definedNames?: ReadonlySet<string>;
  absoluteReferences?: boolean;
}

const NO_NAMES: ReadonlySet<string> = new Set();

/** Whether every 3-D reference in `stored` is read by a function, as this engine reads the file's text back: a sheet
 *  name the printer quotes (`'FALSE:Sheet2'!E2`) can make a span where the formula written had none. */
function readsEverySpanAsStored(stored: string): boolean {
  const read = importedFormula(stored, NO_NAMES);
  return "formula" in read && readsEverySpan(read.formula.slice(1));
}

/**
 * `formula` (with or without its leading `=`) as an Excel file's `<f>` holds it, without the `=`;
 * null when Excel could not parse it, when it calls a function Excel lacks, uses a name Excel would not read (LET, LAMBDA, a
 * defined name not in `definedNames`), holds a 3-D reference no function reads (this engine's error there is its own), or
 * passes one of Excel's limits.
 */
export function excelStoredFormula(formula: string, { definedNames, absoluteReferences = false }: StoredFormulaOptions = {}): string | null {
  const body = formula.replace(/^=/, "");
  if (!readsEverySpan(body)) return null;
  try {
    const parsed = parseExcelFormula(body);
    const safe = parsed !== null && isExcelSafe(parsed, definedNames) ? parsed : null;
    const stored = safe === null ? null : printExcelFormula(absoluteReferences ? withReferencesAbsolute(safe) : safe);
    return stored !== null && stored.length <= EXCEL_MAX_FORMULA_LENGTH && readsEverySpanAsStored(stored) ? stored : null;
  } catch (error) {
    // A tree nested deep enough to overflow the stack is far past Excel's limits.
    if (error instanceof RangeError) return null;
    throw error;
  }
}
