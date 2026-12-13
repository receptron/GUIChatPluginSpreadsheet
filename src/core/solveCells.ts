// Solver over a workbook, for the agent that asked: maximise, minimise or reach a value in one
// formula cell by changing several cells, under constraints. Each trial writes the values into a
// copy of the sheets and calculates; the workbook itself is never changed.

import { NO_CUSTOM_FUNCTIONS, type CustomFunctionSet } from "agentcalc/internal/customFunctions";
import { cutText } from "./cutText";
import { valueText } from "./explainText";
import { enteredAt, formulaIn, type NamedCell, type Workbook } from "./workbookCells";
import { answeredRequests, changingCellProblem, fullName, requestsNote, sameCell, valuesAfter, type CellValue } from "./whatIfValues";
import { allCellsOf, constraintsOf, type ConstraintRow, type LocatedConstraints } from "./solveCellsRead";
import { sizeOf, solveProblem, type SidedValues, type SolveLimits, type SolveFound, type SolveProblem, type SolveResult } from "./solver/solveProblem";
import type { SolveGoal } from "./solver/solveGoal";
import { BRANCH_NODES } from "agentcalc/internal/functions/branch-and-bound-math";
import { sensitivityText, type RowAtOptimum } from "./solveSensitivityText";
import type { SpreadsheetSheet } from "./types";

/** How many solves one reply runs; the rest are counted. */
export const SOLVE_REQUESTS = 3;

/** Each solve's bounds: changing cells and constraint rows, then the search's own. */
export interface SolveCellLimits extends SolveLimits {
  variables: number;
  constraints: number;
}
export const SOLVE_LIMITS: SolveCellLimits = { variables: 50, constraints: 100, evaluations: 5_000, timeMs: 5_000, feasibility: 1e-6 };

/** One solve an agent asked for. */
export interface SolveRequest {
  objective: string;
  goal: SolveGoal;
  /** The value to reach, for the goal "value". */
  value?: number;
  changing: string[];
  constraints?: string[];
  /** Whether a changing cell with no lower bound of its own must be 0 or more, as Excel's Solver does by default. */
  nonNegative?: boolean;
  /** Whether the reply adds each constraint's slack and shadow price and each changing cell's reduced cost. */
  sensitivity?: boolean;
}

/** A request whose cells were found in the workbook. */
interface LocatedSolve extends LocatedConstraints {
  objective: NamedCell;
  changing: NamedCell[];
}

const storedAt = (workbook: Workbook, cell: NamedCell): unknown => workbook.sheets[cell.sheet]?.data[cell.row]?.[cell.col];

/** The request's cells found in the workbook, or the sentence saying why they cannot be. */
function locate(workbook: Workbook, request: SolveRequest): LocatedSolve | string {
  const objective = allCellsOf(workbook, [request.objective], 1);
  if (typeof objective === "string") return `the objective: ${objective}`;
  const changing = allCellsOf(workbook, request.changing, SOLVE_LIMITS.variables);
  if (typeof changing === "string") return `the changing cells: ${changing}`;
  const constraints = constraintsOf(workbook, request.constraints ?? [], changing, SOLVE_LIMITS.constraints);
  if (typeof constraints === "string") return constraints;
  const [cell] = objective;
  return cell ? { objective: cell, changing, ...constraints } : "the objective names no cell";
}

/** A changing cell named twice, or null. */
const repeatedCell = (cells: NamedCell[]): NamedCell | null => cells.find((cell, index) => cells.findIndex((other) => sameCell(other, cell)) !== index) ?? null;

/** Why the located cells cannot be solved over, or null. */
function cellsProblem(workbook: Workbook, located: LocatedSolve, request: SolveRequest): string | null {
  if (located.changing.length === 0) return "it names no changing cell";
  if (request.goal === "value" && request.value === undefined) return 'the goal "value" needs a "value" to reach';
  const objectiveName = fullName(workbook, located.objective);
  if (located.changing.some((cell) => sameCell(cell, located.objective))) return `${objectiveName} is both the objective and a changing cell`;
  if (formulaIn(storedAt(workbook, located.objective)) === null) return `${objectiveName} holds no formula, so no changing cell moves it`;
  const repeated = repeatedCell(located.changing);
  if (repeated) return `${fullName(workbook, repeated)} is named twice as a changing cell`;
  return located.changing.map((cell) => changingCellProblem(workbook, cell, "the solver")).find((problem) => problem !== null) ?? null;
}

/** The cells read at each trial: the objective, then each row's left side and any right-side cell. */
const modelCells = (located: LocatedSolve): NamedCell[] => [
  located.objective,
  ...located.rows.flatMap((row) => ("cell" in row.right ? [row.left, row.right.cell] : [row.left])),
];

/** Each row's left and right values, read in `modelCells` order after the objective. */
function sidesOf(rows: ConstraintRow[], values: number[]): { left: number; right: number }[] {
  const position = { next: 1 };
  const take = (): number => values[position.next++] ?? Number.NaN;
  return rows.map((row) => ({ left: take(), right: "cell" in row.right ? take() : row.right.number }));
}

const allNumbers = (values: unknown[]): values is number[] => values.every((value) => typeof value === "number");

/** The objective and each row's left side minus its right, with each row's size; null when any cell is no number. */
function modelOutputs(located: LocatedSolve, values: unknown[]): SidedValues | null {
  if (!allNumbers(values)) return null;
  const sides = sidesOf(located.rows, values);
  return { outputs: [values[0] ?? Number.NaN, ...sides.map(({ left, right }) => left - right)], sizes: sides.map(({ left, right }) => sizeOf(left, right)) };
}

const written = (located: LocatedSolve, x: number[]): CellValue[] => located.changing.map((cell, index) => ({ cell, value: x[index] ?? 0 }));

/** Whether a changing cell has a lower bound of its own: a row "cell >= …" or "cell = …", or a binary mark. */
const boundedBelow = (located: LocatedSolve, cell: NamedCell, index: number): boolean =>
  located.binary[index] === true || located.rows.some((row) => sameCell(row.left, cell) && row.op !== "<=");

/** The problem as the solver reads it: the goal, where to start, the comparisons and each variable's marks. */
function problemOf(workbook: Workbook, located: LocatedSolve, request: SolveRequest): SolveProblem {
  const start = located.changing.map((cell) => {
    const entered = enteredAt(workbook, cell);
    return typeof entered === "number" ? entered : 0;
  });
  const nonNegative = located.changing.map(
    (cell, index) => located.binary[index] === true || (request.nonNegative !== false && !boundedBelow(located, cell, index)),
  );
  const comparisons = located.rows.map((row) => row.op);
  return { goal: request.goal, target: request.value ?? 0, start, comparisons, nonNegative, whole: located.whole, binary: located.binary };
}

/** Whether one row is met, within the feasibility tolerance relative to the size of its sides. */
function meets(op: ConstraintRow["op"], sides: { left: number; right: number }): boolean {
  const slack = SOLVE_LIMITS.feasibility * sizeOf(sides.left, sides.right);
  if (op === "<=") return sides.left <= sides.right + slack;
  return op === ">=" ? sides.left >= sides.right - slack : Math.abs(sides.left - sides.right) <= slack;
}

/** A phrase when the objective at x is not what the linear model predicted, so the model is not linear everywhere. */
function objectiveMiss(workbook: Workbook, located: LocatedSolve, actual: number, result: SolveFound): string[] {
  if (result.kind !== "optimal" || meets("=", { left: actual, right: result.predicted })) return [];
  return [`${fullName(workbook, located.objective)} is ${actual}, not the ${result.predicted} a linear model gives`];
}

/** The model at the values found as the workbook calculates it: the objective, each row's sides, and a phrase for each thing that does not hold. */
interface CheckedAt {
  objective: unknown;
  sides: { left: number; right: number }[];
  broken: string[];
}

function checkAt(workbook: Workbook, located: LocatedSolve, result: SolveFound): CheckedAt {
  const values = valuesAfter(workbook, written(located, result.x), modelCells(located));
  if (!allNumbers(values)) return { objective: values[0], sides: [], broken: ["a cell the model reads is not a number there"] };
  const sides = sidesOf(located.rows, values);
  const broken = located.rows.flatMap((row, index) => {
    const side = sides[index];
    return side && !meets(row.op, side) ? [`${fullName(workbook, row.left)} is ${side.left}, not ${row.op} ${side.right}`] : [];
  });
  return { objective: values[0], sides, broken: [...objectiveMiss(workbook, located, values[0] ?? Number.NaN, result), ...broken] };
}

/** `Model!E1 <= 100` or `Model!E1 <= Model!F1`: a row as the report names it. */
const rowWritten = (workbook: Workbook, row: ConstraintRow): string =>
  `${fullName(workbook, row.left)} ${row.op} ${"cell" in row.right ? fullName(workbook, row.right.cell) : row.right.number}`;

/** How close a row's sides must be, relative to their size, to count as binding: the workbook's rounding only, far inside
 *  the feasibility tolerance, so a row with a small slack is reported with it. */
const BINDING_TOLERANCE = 1e-9;
const isBinding = (side: { left: number; right: number }): boolean => Math.abs(side.left - side.right) <= BINDING_TOLERANCE * sizeOf(side.left, side.right);
/** A row's slack, to the significant digits its sides carry: the rounding of their subtraction (1.0000005 − 1) is not shown. */
const SIDE_DIGITS = 12;
function slackOf(side: { left: number; right: number }): number {
  const gap = Math.abs(side.left - side.right);
  if (gap === 0) return 0;
  const lost = Math.floor(Math.log10(sizeOf(side.left, side.right) / gap));
  return Number(gap.toPrecision(Math.max(1, SIDE_DIGITS - Math.max(0, lost))));
}

/** Each row at the values found: binding when its sides are equal within BINDING_TOLERANCE, else its slack. */
const rowsAtOptimum = (workbook: Workbook, located: LocatedSolve, sides: CheckedAt["sides"]): RowAtOptimum[] =>
  located.rows.map((row, index) => {
    const side = sides[index] ?? { left: Number.NaN, right: Number.NaN };
    return { written: rowWritten(workbook, row), binding: row.op === "=" || isBinding(side), slack: slackOf(side) };
  });

/** The sensitivity sentence with a space before it, when the request asked for one; else "". */
function sensitivityPart(workbook: Workbook, located: LocatedSolve, request: SolveRequest, result: SolveFound, sides: CheckedAt["sides"]): string {
  if (request.sensitivity !== true) return "";
  const changing = located.changing.map((cell) => fullName(workbook, cell));
  return ` ${sensitivityText(rowsAtOptimum(workbook, located, sides), changing, result.kind === "optimal" ? result.sensitivity : "not linear")}`;
}

/** `maximise Model!D1 by changing Inputs!B1:B3`, as the request put it. */
function headOf(workbook: Workbook, located: LocatedSolve, request: SolveRequest): string {
  const objective = fullName(workbook, located.objective);
  const aim = request.goal === "value" ? `make ${objective} = ${request.value ?? ""}` : `${request.goal === "max" ? "maximise" : "minimise"} ${objective}`;
  return `Solve: ${aim} by changing ${request.changing.map((changed) => cutText(changed)).join(", ")}`;
}

/** How the answer was found, by its kind. */
const METHOD_TEXT: Record<"optimal" | "local", (wholes: boolean) => string> = {
  optimal: (wholes) =>
    `optimal (the model is linear: solved exactly by the simplex method${wholes ? ", with branch and bound over the whole-number cells" : ""})`,
  local: () => "a local optimum (the model is not linear, so it was searched from the cells' current values; another start may find a better value)",
};

/** The sentence for values found: how, the values, the objective then, and whether the workbook meets every constraint there. */
function foundText(workbook: Workbook, located: LocatedSolve, request: SolveRequest, result: SolveFound): string {
  const check = checkAt(workbook, located, result);
  const values = located.changing.map((cell, index) => `${fullName(workbook, cell)} = ${result.x[index] ?? 0}`).join(", ");
  const objective = `${fullName(workbook, located.objective)} is then ${valueText(check.objective)}`;
  const tail = `${result.evaluations} calculations. The workbook is unchanged: write the values yourself if you want them.`;
  if (check.broken.length > 0) {
    return `${headOf(workbook, located, request)}: no solution confirmed. The search gave ${values}, but calculated there the workbook does not hold to it: ${check.broken.join("; ")}.${result.kind === "optimal" ? " The model may not be linear everywhere." : ""} ${tail}`;
  }
  const how = METHOD_TEXT[result.kind](located.whole.some(Boolean) || located.binary.some(Boolean));
  const report = sensitivityPart(workbook, located, request, result, check.sides);
  return `${headOf(workbook, located, request)}: ${how}. ${values}; ${objective}. Every constraint is met.${report} ${tail}`;
}

type NotFound = Exclude<SolveResult, SolveFound>;

/** Why nothing was found, as a clause, by the kind of result. */
function notFoundText(objective: string, request: SolveRequest, result: NotFound): string {
  if (result.kind === "no number") return `not run: ${objective} or a cell a constraint reads is not a number at the cells' current values`;
  if (result.kind === "whole needs linear") return "not run: int and bin constraints need a linear model, and this one is not linear";
  if (result.kind === "unbounded") return `no optimum: ${objective} can ${request.goal === "min" ? "fall" : "grow"} without limit within the constraints`;
  if (result.kind === "infeasible") {
    return result.linear
      ? "no solution: no values of the changing cells meet every constraint (the model is linear, so none exist)"
      : `no values found that meet every constraint, after ${result.evaluations} calculations from the cells' current values (the model is not linear, so another start may find some)`;
  }
  return result.linear
    ? `stopped at its limit of ${BRANCH_NODES} linear programs or ${SOLVE_LIMITS.timeMs} ms before the search finished`
    : `stopped at its limit of ${SOLVE_LIMITS.evaluations} calculations or ${SOLVE_LIMITS.timeMs} ms before settling, after ${result.evaluations} calculations`;
}

/** One solve's sentence. */
function solveOne(workbook: Workbook, request: SolveRequest, now: () => number): string {
  const located = locate(workbook, request);
  if (typeof located === "string") return `Solve not run: ${located}.`;
  const refused = cellsProblem(workbook, located, request);
  if (refused !== null) return `Solve not run: ${refused}.`;
  const model = (x: number[]): SidedValues | null => modelOutputs(located, valuesAfter(workbook, written(located, x), modelCells(located)));
  const result = solveProblem(problemOf(workbook, located, request), model, SOLVE_LIMITS, now);
  if (result.kind === "optimal" || result.kind === "local") return foundText(workbook, located, request, result);
  return `${headOf(workbook, located, request)}: ${notFoundText(fullName(workbook, located.objective), request, result)}. The workbook is unchanged.`;
}

/** Each solve asked for, at most SOLVE_REQUESTS of them. `now` is the clock the time limit reads. */
export const solveCells = (
  sheets: SpreadsheetSheet[],
  requests: SolveRequest[],
  functions: CustomFunctionSet = NO_CUSTOM_FUNCTIONS,
  now: () => number = Date.now,
): string[] =>
  answeredRequests(sheets, requests, functions, { limit: SOLVE_REQUESTS, noun: "solve(s)" }, (workbook, request) => solveOne(workbook, request, now));

/** The text a reply carries about them, or "" when none were asked for. */
export const solveCellsNote = (lines: string[]): string => requestsNote("Solves asked for", lines);
