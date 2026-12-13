// Numbers written into a run of formulas that otherwise follow one pattern: `=B2*1.08` down a column is
// consistent, so the inconsistent-formula rule finds nothing, yet the rate lives in every formula rather
// than in one input cell. A run is three or more formulas side by side along a column (or, for cells in
// no such column run, a row) of one R1C1 form; a constant is a number taken by + - * or / other than 0
// and 1 (no change, or a step). A number that is itself a function's argument (ROUND's digits) is not such an
// operand; one in arithmetic inside an argument (`SUM(B1*2)`) is. Pure.

import { formulaTokens, isWhitespace, type FormulaToken } from "agentcalc/internal/formulaTokens";
import type { AuditCells } from "./auditCells";
import { patternKey, type GridCell } from "./formulaPattern";

export interface PatternConstant {
  first: GridCell;
  last: GridCell;
  /** The run's first formula, as written. */
  formula: string;
  constants: string[];
}

/** A run must hold this many formulas to be a pattern. */
export const MIN_RUN = 3;
const ARITHMETIC: ReadonlySet<string> = new Set(["+", "-", "*", "/"]);
const NEUTRAL = new Set([0, 1]);
const PERCENT = 100;

const isArithmetic = (token: FormulaToken | undefined): boolean => token !== undefined && token.kind === "other" && ARITHMETIC.has(token.text);

/** Tokens after which a sign is unary and the number it signs stands alone: a lone `=-2`, `(-2`, `,-2`. */
const STARTS: ReadonlySet<string> = new Set(["(", ",", "="]);

/** Whether the number at `index` (a percent sign after it at `percent`) is an operand of + - * /. */
function isOperand(tokens: readonly FormulaToken[], index: number, percent: boolean): boolean {
  if (isArithmetic(tokens[index + (percent ? 2 : 1)])) return true;
  return isArithmetic(tokens[index - 1]) && !STARTS.has(tokens[index - 2]?.text ?? "=");
}

/** The numbers `formula` takes as operands of + - * /, other than 0 and 1 by value (`100%` is 1), each once (`5%` with its sign). */
export function arithmeticConstants(formula: string): string[] {
  const tokens = formulaTokens(formula).filter((token) => !isWhitespace(token));
  const found = tokens.flatMap((token, index) => {
    if (token.kind !== "number") return [];
    const percent = tokens[index + 1]?.text === "%";
    if (NEUTRAL.has(Number(token.text) / (percent ? PERCENT : 1))) return [];
    return isOperand(tokens, index, percent) ? [percent ? `${token.text}%` : token.text] : [];
  });
  return [...new Set(found)];
}

interface Keyed {
  cell: GridCell;
  key: string;
}

/** Whether `next` continues the run ending at `last` along the axis: the next cell over, of the same form. */
const continues = (last: Keyed, next: Keyed, alongRows: boolean): boolean =>
  last.key === next.key &&
  (alongRows ? last.cell.col === next.cell.col && next.cell.row === last.cell.row + 1 : last.cell.row === next.cell.row && next.cell.col === last.cell.col + 1);

/** The runs of one form along columns (`alongRows`) or rows, MIN_RUN long at least. */
function runsOf(keyed: readonly Keyed[], alongRows: boolean): Keyed[][] {
  const ordered = keyed.toSorted((a, b) =>
    alongRows ? a.cell.col - b.cell.col || a.cell.row - b.cell.row : a.cell.row - b.cell.row || a.cell.col - b.cell.col,
  );
  const runs = ordered.reduce<Keyed[][]>((found, each) => {
    const current = found.at(-1);
    const last = current?.at(-1);
    if (current !== undefined && last !== undefined && continues(last, each, alongRows)) current.push(each);
    else found.push([each]);
    return found;
  }, []);
  return runs.filter((run) => run.length >= MIN_RUN);
}

const cellName = ({ row, col }: GridCell): string => `${row},${col}`;

/** A run as the audit names it: its ends, its first formula and that formula's constants. */
function constantRun(run: readonly Keyed[], cells: AuditCells): PatternConstant[] {
  const [head, tail] = [run[0], run.at(-1)];
  const formula = head === undefined ? null : cells.formulaAt(head.cell);
  if (head === undefined || tail === undefined || formula === null) return [];
  return [{ first: head.cell, last: tail.cell, formula, constants: arithmeticConstants(formula) }];
}

/** The runs of formulas writing a constant: column runs first, then row runs of cells in no column run, in reading order. */
export function patternConstants(cells: AuditCells): PatternConstant[] {
  const keyed = cells.formulaCells.flatMap((cell) => {
    const formula = cells.formulaAt(cell);
    return formula === null || arithmeticConstants(formula).length === 0 ? [] : [{ cell, key: patternKey(formula, cell) }];
  });
  const columns = runsOf(keyed, true);
  const inColumn = new Set(columns.flat().map((each) => cellName(each.cell)));
  const runs = [
    ...columns,
    ...runsOf(
      keyed.filter((each) => !inColumn.has(cellName(each.cell))),
      false,
    ),
  ];
  return runs.flatMap((run) => constantRun(run, cells)).toSorted((a, b) => a.first.row - b.first.row || a.first.col - b.first.col);
}
