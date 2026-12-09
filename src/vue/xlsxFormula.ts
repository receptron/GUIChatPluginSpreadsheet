/**
 * A formula as an Excel file stores it, or null when Excel would not read it as this engine does: parsed
 * with Excel's grammar, kept only when every node is on the allowlist, and written back in Excel's spelling.
 */

import { isExcelSafe } from "./excelFormulaAllowlist";
import { parseExcelFormula } from "./excelFormulaParser";
import { printExcelFormula } from "./excelFormulaPrinter";
import { withReferencesAbsolute } from "./excelAbsoluteReferences";
import { storedLambdaTree } from "./excelLambda";
import type { FormulaNode } from "./excelFormulaAst";

// Excel's specification limit on the characters of a formula.
export const EXCEL_MAX_FORMULA_LENGTH = 8192;

/** How a formula is written: the defined names the file holds for its sheet (upper-case), those of them that are
 *  LAMBDAs, whether its references are made absolute, and whether it is a named LAMBDA's definition (excelLambda.ts). */
export interface StoredFormulaOptions {
  definedNames?: ReadonlySet<string>;
  lambdaNames?: ReadonlySet<string>;
  absoluteReferences?: boolean;
  namedLambda?: boolean;
}

const NO_NAMES: ReadonlySet<string> = new Set();

/** `parsed` when Excel reads it as this engine does, as a named LAMBDA when `options` says it is one; else null. */
function safeTree(parsed: FormulaNode, options: StoredFormulaOptions): FormulaNode | null {
  const { definedNames = NO_NAMES, lambdaNames = NO_NAMES } = options;
  if (options.namedLambda === true) return storedLambdaTree(parsed, definedNames, lambdaNames);
  return isExcelSafe(parsed, definedNames, lambdaNames) ? parsed : null;
}

/**
 * `formula` (with or without its leading `=`) as an Excel file's `<f>` holds it, without the `=`;
 * null when Excel could not parse it, when it calls a function Excel lacks, uses a name Excel would not read (LET, LAMBDA, a
 * defined name not in `definedNames`, a call of one not in `lambdaNames`), or passes one of Excel's limits.
 */
export function excelStoredFormula(formula: string, options: StoredFormulaOptions = {}): string | null {
  try {
    const parsed = parseExcelFormula(formula.replace(/^=/, ""));
    const safe = parsed === null ? null : safeTree(parsed, options);
    const stored = safe === null ? null : printExcelFormula(options.absoluteReferences === true ? withReferencesAbsolute(safe) : safe);
    return stored !== null && stored.length <= EXCEL_MAX_FORMULA_LENGTH ? stored : null;
  } catch (error) {
    // A tree nested deep enough to overflow the stack is far past Excel's limits.
    if (error instanceof RangeError) return null;
    throw error;
  }
}
