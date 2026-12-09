/**
 * A named LAMBDA as an Excel file stores it: `_xlfn.LAMBDA(_xlpm.x,_xlpm.x*2)`, each parameter, where it is declared
 * and wherever it is read, under `_xlpm.`. Only a LAMBDA whose parameters are plain names and whose body Excel reads as
 * this engine does (excelFormulaAllowlist.ts) is written; the engine's own optional `[y]` parameters never parse here. Pure.
 */

import { isExcelSafe } from "./excelFormulaAllowlist";
import { withLeavesMapped, type FormulaNode, type NameNode } from "./excelFormulaAst";

const PARAMETER_PREFIX = "_xlpm.";

// Excel refuses `R` and `C` as names, reading them as the current row and column in R1C1.
const R1C1_LETTERS = new Set(["R", "C"]);

/** The parameters of a LAMBDA: the names before its last argument, each a plain name, none twice. */
function parametersOf(args: readonly FormulaNode[]): NameNode[] | null {
  const declared = args.slice(0, -1);
  const names = declared.filter((node): node is NameNode => node.kind === "name" && node.sheet === undefined);
  const keys = new Set(names.map((node) => node.name.toUpperCase()));
  const plain = names.length === declared.length && keys.size === names.length;
  return plain && ![...keys].some((key) => R1C1_LETTERS.has(key)) ? names : null;
}

/** `node` under `_xlpm.` when it is a plain name of `parameters` (upper-case). */
const storedParameter = (node: FormulaNode, parameters: ReadonlySet<string>): FormulaNode =>
  node.kind === "name" && node.sheet === undefined && parameters.has(node.name.toUpperCase()) ? { ...node, name: `${PARAMETER_PREFIX}${node.name}` } : node;

const without = (keys: ReadonlySet<string>, removed: ReadonlySet<string>): ReadonlySet<string> => new Set([...keys].filter((key) => !removed.has(key)));

/**
 * `root`, a defined name's definition, as Excel stores a named LAMBDA, or null when it is not a LAMBDA of plain parameters
 * whose body Excel reads as this engine does. The body sees its parameters as names, over any name of the same spelling.
 */
export function storedLambdaTree(root: FormulaNode, definedNames: ReadonlySet<string>, lambdaNames: ReadonlySet<string>): FormulaNode | null {
  if (root.kind !== "call" || root.name !== "LAMBDA" || root.args.length === 0) return null;
  const parameters = parametersOf(root.args);
  const body = root.args.at(-1);
  if (parameters === null || body === undefined) return null;
  const keys = new Set(parameters.map((node) => node.name.toUpperCase()));
  if (!isExcelSafe(body, new Set([...definedNames, ...keys]), without(lambdaNames, keys))) return null;
  return withLeavesMapped(root, (node) => storedParameter(node, keys));
}
