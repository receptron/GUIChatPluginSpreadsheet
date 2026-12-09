/**
 * A formula as an Excel file stores it, or null when Excel would not read it as this engine does: parsed
 * with Excel's grammar, kept only when every node is on the allowlist, and written back in Excel's spelling.
 */

import { isExcelSafe } from "./excelFormulaAllowlist";
import { parseExcelFormula } from "./excelFormulaParser";
import { printExcelFormula } from "./excelFormulaPrinter";
import { withReferencesAbsolute } from "./excelAbsoluteReferences";
import { holdsLoneSpan } from "./excelLoneSpans";

// Excel's specification limit on the characters of a formula.
export const EXCEL_MAX_FORMULA_LENGTH = 8192;

/** How a formula is written: the defined names the file holds for its sheet (upper-case), whether its references are made
 *  absolute, and whether a 3-D reference is refused outside a function that reads one (excelLoneSpans.ts). */
export interface StoredFormulaOptions {
  definedNames?: ReadonlySet<string>;
  absoluteReferences?: boolean;
  spansOnlyInReaders?: boolean;
}

/**
 * `formula` (with or without its leading `=`) as an Excel file's `<f>` holds it, without the `=`;
 * null when Excel could not parse it, when it calls a function Excel lacks, uses a name Excel would not read (LET, LAMBDA, a
 * defined name not in `definedNames`), or passes one of Excel's limits.
 */
export function excelStoredFormula(formula: string, options: StoredFormulaOptions = {}): string | null {
  const { definedNames, absoluteReferences = false, spansOnlyInReaders = false } = options;
  try {
    const parsed = parseExcelFormula(formula.replace(/^=/, ""));
    const isRefused = parsed === null || !isExcelSafe(parsed, definedNames) || (spansOnlyInReaders && holdsLoneSpan(parsed));
    const safe = isRefused ? null : parsed;
    const stored = safe === null ? null : printExcelFormula(absoluteReferences ? withReferencesAbsolute(safe) : safe);
    return stored !== null && stored.length <= EXCEL_MAX_FORMULA_LENGTH ? stored : null;
  } catch (error) {
    // A tree nested deep enough to overflow the stack is far past Excel's limits.
    if (error instanceof RangeError) return null;
    throw error;
  }
}
