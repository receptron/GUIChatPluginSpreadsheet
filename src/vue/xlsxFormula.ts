/**
 * A formula as an Excel file stores it, or null when Excel would not read it as this engine does: parsed
 * with Excel's grammar, kept only when every node is on the allowlist, and written back in Excel's spelling.
 */

import { isExcelSafe, type LambdaArities } from "./excelFormulaAllowlist";
import { parseExcelFormula } from "./excelFormulaParser";
import { printExcelFormula } from "./excelFormulaPrinter";
import { withReferencesAbsolute } from "./excelAbsoluteReferences";
import { storedLambdaTree } from "./excelLambda";
import type { FormulaNode } from "./excelFormulaAst";
import { readsEverySpan } from "agentcalc/internal/threeDReferences";
import { importedFormula } from "../core/xlsxFormulaImport";
import { holdsSheetSpanReading } from "./rangeSheets";

// Excel's specification limit on the characters of a formula.
export const EXCEL_MAX_FORMULA_LENGTH = 8192;

/** How a formula is written: the defined names the file holds for its sheet (upper-case), those of them that are
 *  LAMBDAs, whether its references are made absolute, and whether it is a named LAMBDA's definition (excelLambda.ts). */
export interface StoredFormulaOptions {
  definedNames?: ReadonlySet<string>;
  lambdaArities?: LambdaArities;
  absoluteReferences?: boolean;
  namedLambda?: boolean;
}

const NO_NAMES: ReadonlySet<string> = new Set();
const NO_LAMBDAS: LambdaArities = new Map();

/** `parsed` when Excel reads it as this engine does, as a named LAMBDA when `options` says it is one; else null. */
function safeTree(parsed: FormulaNode, options: StoredFormulaOptions): FormulaNode | null {
  const { definedNames = NO_NAMES, lambdaArities = NO_LAMBDAS } = options;
  if (options.namedLambda === true) return storedLambdaTree(parsed, definedNames, lambdaArities);
  return isExcelSafe(parsed, definedNames, lambdaArities) ? parsed : null;
}

/** Whether every 3-D reference in `stored` is read by a function, as this engine reads the file's text back: a sheet
 *  name the printer quotes (`'FALSE:Sheet2'!E2`) can make a span where the formula written had none. */
function readsEverySpanAsStored(stored: string): boolean {
  const read = importedFormula(stored, NO_NAMES);
  return "formula" in read && readsEverySpan(read.formula.slice(1));
}

/**
 * `formula` (with or without its leading `=`) as an Excel file's `<f>` holds it, without the `=`;
 * null when Excel could not parse it, when it calls a function Excel lacks, uses a name Excel would not read (LET, LAMBDA, a
 * defined name not in `definedNames`, a call of one not in `lambdaArities` or with another number of arguments), holds a 3-D reference no function reads (this
 * engine's error there is its own) or a range whose text would read back as a 3-D one, or passes one of Excel's limits.
 */
export function excelStoredFormula(formula: string, options: StoredFormulaOptions = {}): string | null {
  const body = formula.replace(/^=/, "");
  if (!readsEverySpan(body)) return null;
  try {
    const parsed = parseExcelFormula(body);
    const safe = parsed === null ? null : safeTree(parsed, options);
    const printed = safe === null || options.absoluteReferences !== true ? safe : withReferencesAbsolute(safe);
    const stored = printed === null || holdsSheetSpanReading(printed) ? null : printExcelFormula(printed);
    return stored !== null && stored.length <= EXCEL_MAX_FORMULA_LENGTH && readsEverySpanAsStored(stored) ? stored : null;
  } catch (error) {
    // A tree nested deep enough to overflow the stack is far past Excel's limits.
    if (error instanceof RangeError) return null;
    throw error;
  }
}
