/**
 * A formula as an Excel file stores it, or null when Excel would not read it as this engine does: parsed
 * with Excel's grammar, kept only when every node is on the allowlist, and written back in Excel's spelling.
 */

import { isExcelSafe } from "./excelFormulaAllowlist";
import { parseExcelFormula } from "./excelFormulaParser";
import { printExcelFormula } from "./excelFormulaPrinter";

// Excel's specification limit on the characters of a formula.
export const EXCEL_MAX_FORMULA_LENGTH = 8192;

/**
 * `formula` (with or without its leading `=`) as an Excel file's `<f>` holds it, without the `=`;
 * null when Excel could not parse it, when it calls a function Excel lacks, uses a name Excel would not read (LET, LAMBDA, a
 * defined name) other than `keptNames`, which the caller writes back, or passes one of Excel's limits.
 */
export function excelStoredFormula(formula: string, keptNames?: ReadonlySet<string>): string | null {
  try {
    const parsed = parseExcelFormula(formula.replace(/^=/, ""));
    const stored = parsed !== null && isExcelSafe(parsed, keptNames) ? printExcelFormula(parsed) : null;
    return stored !== null && stored.length <= EXCEL_MAX_FORMULA_LENGTH ? stored : null;
  } catch (error) {
    // A tree nested deep enough to overflow the stack is far past Excel's limits.
    if (error instanceof RangeError) return null;
    throw error;
  }
}
