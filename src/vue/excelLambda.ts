/**
 * A named LAMBDA as an Excel file stores it: `_xlfn.LAMBDA(_xlpm.x,_xlpm.x*2)`, each parameter, where it is declared
 * and wherever it is read, under `_xlpm.`. Only a LAMBDA whose parameters are plain names Excel takes and whose body Excel reads as
 * this engine does (excelFormulaAllowlist.ts) is written; the engine's own optional `[y]` parameters never parse here. Pure.
 */

import { MAX_NAME_CHARACTERS } from "agentcalc/internal/definedNames";
import { isExcelSafe, type LambdaArities } from "./excelFormulaAllowlist";
import { withLeavesMapped, type FormulaNode, type NameNode } from "./excelFormulaAst";

const PARAMETER_PREFIX = "_xlpm.";

// Excel refuses a name it could read as an R1C1 reference (`R`, `C`, `RC`, `R1C`, `R2C3`) or longer than a name may be,
// and a LAMBDA parameter with a period in it.
const R1C1_LIKE = /^(?:R\d*(?:C\d*)?|C\d*)$/i;

/** Whether Excel takes `name` (as written) as a LAMBDA parameter. */
const isExcelParameter = (name: string): boolean => !R1C1_LIKE.test(name) && !name.includes(".") && [...name].length <= MAX_NAME_CHARACTERS;

/** The parameters of a LAMBDA: the names before its last argument, each a plain name, none twice. */
function parametersOf(args: readonly FormulaNode[]): NameNode[] | null {
  const declared = args.slice(0, -1);
  const names = declared.filter((node): node is NameNode => node.kind === "name" && node.sheet === undefined);
  const keys = new Set(names.map((node) => node.name.toUpperCase()));
  const plain = names.length === declared.length && keys.size === names.length;
  return plain && names.every((node) => isExcelParameter(node.name)) ? names : null;
}

/** `node` under `_xlpm.` when it is a plain name of `parameters` (upper-case). */
const storedParameter = (node: FormulaNode, parameters: ReadonlySet<string>): FormulaNode =>
  node.kind === "name" && node.sheet === undefined && parameters.has(node.name.toUpperCase()) ? { ...node, name: `${PARAMETER_PREFIX}${node.name}` } : node;

const without = (arities: LambdaArities, removed: ReadonlySet<string>): LambdaArities => new Map([...arities].filter(([key]) => !removed.has(key)));

/**
 * `root`, a defined name's definition, as Excel stores a named LAMBDA, or null when it is not a LAMBDA of plain parameters
 * whose body Excel reads as this engine does. The body sees its parameters as names, over any name of the same spelling.
 */
export function storedLambdaTree(root: FormulaNode, definedNames: ReadonlySet<string>, lambdaArities: LambdaArities): FormulaNode | null {
  if (root.kind !== "call" || root.name !== "LAMBDA" || root.args.length === 0) return null;
  const parameters = parametersOf(root.args);
  const body = root.args.at(-1);
  if (parameters === null || body === undefined) return null;
  const keys = new Set(parameters.map((node) => node.name.toUpperCase()));
  if (!isExcelSafe(body, new Set([...definedNames, ...keys]), without(lambdaArities, keys))) return null;
  return withLeavesMapped(root, (node) => storedParameter(node, keys));
}

/** How many parameters the LAMBDA `root` takes; null when it is not a call of LAMBDA. */
export const lambdaArity = (root: FormulaNode | null): number | null =>
  root?.kind === "call" && root.name === "LAMBDA" && root.args.length > 0 ? root.args.length - 1 : null;
