// An optimisation over a model known only by its values: the objective and each constraint's
// left side minus its right side, as functions of the variables. A model found linear is solved
// exactly by the simplex (with branch and bound for whole numbers); any other by a bounded local search.

import { solveWhole } from "agentcalc/internal/functions/branch-and-bound-math";
import { linearModel, type LinearModel } from "./linearModel";
import { minimizeConstrained, type ConstrainedValues } from "./augmentedLagrangian";
import type { LinearPrices, LinearRow } from "agentcalc/internal/functions/simplex-math";
import { sensitivityOf, type NoSensitivity, type Sensitivity } from "./sensitivity";
import type { SolveGoal } from "./solveGoal";

export type Comparison = "<=" | ">=" | "=";

/** What to solve. The model's output 0 is the objective; output k + 1 is constraint k's left side minus its right. */
export interface SolveProblem {
  goal: SolveGoal;
  /** The value the objective should equal, for the goal "value". */
  target: number;
  start: number[];
  comparisons: Comparison[];
  /** Each variable: whether it must be 0 or more, a whole number, or 0 or 1. */
  nonNegative: boolean[];
  whole: boolean[];
  binary: boolean[];
}

/** The model at one point: its outputs, and each constraint's size (the larger of 1 and its sides' magnitudes) its feasibility is relative to. */
export interface SidedValues {
  outputs: number[];
  sizes: number[];
}

/** The model at x, or null when a value it reads is no number. */
export type SidedModel = (x: number[]) => SidedValues | null;

export interface SolveLimits {
  evaluations: number;
  timeMs: number;
  /** How far a constraint may be violated, relative to its size, and still count as met: room for rounding in the
   *  values a search found, not a widening of the constraints: the simplex decides feasibility with its own rounding tolerance only. */
  feasibility: number;
}

export type SolveResult =
  | {
      kind: "optimal";
      x: number[];
      evaluations: number;
      /** The objective the linear model gives at x. */
      predicted: number;
      /** The prices at the optimum, or why the model has none. */
      sensitivity: Sensitivity | NoSensitivity;
    }
  | { kind: "local"; x: number[]; evaluations: number }
  | { kind: "infeasible"; linear: boolean; evaluations: number }
  | { kind: "unbounded"; linear: boolean; evaluations: number }
  | { kind: "limit"; linear: boolean; evaluations: number }
  | { kind: "no number"; evaluations: number }
  | { kind: "whole needs linear"; evaluations: number };

/** A result with values found. */
export type SolveFound = Extract<SolveResult, { x: number[] }>;

/** A search that ended without values: no feasible ones, no optimum, or out of calculations or time. */
const notFound = (kind: "infeasible" | "unbounded" | "limit", linear: boolean, evaluations: number): SolveResult => {
  if (kind === "infeasible") return { kind, linear, evaluations };
  return kind === "unbounded" ? { kind, linear, evaluations } : { kind, linear, evaluations };
};

/** The nonlinear search's tolerance on the objective between rounds, relative to its size. */
const OBJECTIVE_TOLERANCE = 1e-10;

/** How each variable is made of program columns: one column when it is 0 or more, else the difference of two. */
function columnsOf(problem: SolveProblem): number[][] {
  const counts = problem.nonNegative.map((nonNegative) => (nonNegative ? 1 : 2));
  const width = counts.reduce((total, count) => total + count, 0);
  const firsts = counts.map((_, index) => counts.slice(0, index).reduce((total, count) => total + count, 0));
  return firsts.map((first, index) =>
    Array.from({ length: width }, (_, column) => (column === first ? 1 : column === first + 1 && counts[index] === 2 ? -1 : 0)),
  );
}

/** A row of the model's slopes over variables, turned into one over program columns. */
const overColumns = (slopes: number[], columns: number[][]): number[] =>
  (columns[0] ?? []).map((_, column) => slopes.reduce((total, slope, variable) => total + slope * (columns[variable]?.[column] ?? 0), 0));

/** The program's rows: each constraint, each binary variable's bound of 1, and the objective's target. */
function linearRows(problem: SolveProblem, model: LinearModel, columns: number[][]): LinearRow[] {
  const constraintRows = problem.comparisons.map((op, index) => ({
    coefficients: overColumns(model.slopes[index + 1] ?? [], columns),
    op,
    rhs: -(model.constants[index + 1] ?? 0),
  }));
  const binaryRows = problem.binary.flatMap((binary, variable): LinearRow[] => (binary ? [{ coefficients: columns[variable] ?? [], op: "<=", rhs: 1 }] : []));
  const targetRow: LinearRow = { coefficients: overColumns(model.slopes[0] ?? [], columns), op: "=", rhs: problem.target - (model.constants[0] ?? 0) };
  return [...constraintRows, ...binaryRows, ...(problem.goal === "value" ? [targetRow] : [])];
}

/** The objective to maximise over program columns: the model's for "max", its negative for "min", none for "value". */
function linearObjective(problem: SolveProblem, model: LinearModel, columns: number[][]): number[] {
  const slopes = overColumns(model.slopes[0] ?? [], columns);
  if (problem.goal === "value") return slopes.map(() => 0);
  return problem.goal === "max" ? slopes : slopes.map((slope) => -slope);
}

/** A whole variable's value snapped to the whole number it is within the tolerance of. */
const snapped = (problem: SolveProblem, x: number[]): number[] =>
  x.map((value, index) => (problem.whole[index] || problem.binary[index] ? Math.round(value) : value));

/** The prices at a linear optimum, or why there are none: whole numbers or a value to reach leave nothing to price. */
function sensitivityAt(problem: SolveProblem, prices: LinearPrices | undefined, columns: number[][], wholes: number): Sensitivity | NoSensitivity {
  if (wholes > 0) return "whole";
  if (problem.goal === "value" || prices === undefined) return "value goal";
  return sensitivityOf(problem.goal, prices, problem.comparisons.length, columns);
}

/** The linear model solved exactly: by the simplex, with branch and bound over the whole variables. */
function solveLinearModel(problem: SolveProblem, model: LinearModel, evaluations: number, stopped: () => boolean): SolveResult {
  const columns = columnsOf(problem);
  const wholes = columns.filter((_, variable) => problem.whole[variable] === true || problem.binary[variable] === true);
  const result = solveWhole({ objective: linearObjective(problem, model, columns), rows: linearRows(problem, model, columns) }, wholes, stopped);
  if (result.kind !== "optimal") return notFound(result.kind, true, evaluations);
  const x = columns.map((row) => row.reduce((total, weight, column) => total + weight * (result.x[column] ?? 0), 0));
  const solved = snapped(problem, x);
  const predicted = (model.constants[0] ?? 0) + (model.slopes[0] ?? []).reduce((total, slope, index) => total + slope * (solved[index] ?? 0), 0);
  return { kind: "optimal", x: solved, evaluations, predicted, sensitivity: sensitivityAt(problem, result.prices, columns, wholes.length) };
}

/** The size a comparison's feasibility is relative to: the larger of 1 and its sides' magnitudes. */
export const sizeOf = (...sides: number[]): number => Math.max(1, ...sides.map(Math.abs));

/** A constraint as the local search reads it (≤ 0 or = 0), with its size. */
interface Bound {
  value: number;
  size: number;
}

/** Each constraint as ≤ 0 or = 0 with its size: the rows, each variable's bound of 0, and the objective's target. */
function boundsOf(problem: SolveProblem, { outputs, sizes }: SidedValues, x: number[]): { inequalities: Bound[]; equalities: Bound[] } {
  const rows = problem.comparisons.map((op, index) => ({ op, value: outputs[index + 1] ?? 0, size: sizes[index] ?? 1 }));
  const objective = outputs[0] ?? 0;
  const inequalities = [
    ...rows.flatMap(({ op, value, size }) => (op === "<=" ? [{ value, size }] : op === ">=" ? [{ value: -value, size }] : [])),
    ...x.flatMap((value, index) => (problem.nonNegative[index] ? [{ value: -value, size: sizeOf(value) }] : [])),
  ];
  const equalities = [
    ...rows.flatMap(({ op, value, size }) => (op === "=" ? [{ value, size }] : [])),
    ...(problem.goal === "value" ? [{ value: objective - problem.target, size: sizeOf(objective, problem.target) }] : []),
  ];
  return { inequalities, equalities };
}

/** The model's values as the local search reads them: the objective to minimise, and each constraint with its size. */
function constrainedValues(problem: SolveProblem, values: SidedValues, x: number[]): ConstrainedValues {
  const objective = values.outputs[0] ?? 0;
  const { inequalities, equalities } = boundsOf(problem, values, x);
  const signed = problem.goal === "max" ? -objective : problem.goal === "min" ? objective : 0;
  const sizes = { inequalities: inequalities.map(({ size }) => size), equalities: equalities.map(({ size }) => size) };
  return { objective: signed, inequalities: inequalities.map(({ value }) => value), equalities: equalities.map(({ value }) => value), sizes };
}

/** A model that is not linear, searched locally from the start within the limits. */
function solveNonlinear(problem: SolveProblem, f: SidedModel, limits: SolveLimits, stopped: () => boolean, spent: number): SolveResult {
  if (problem.whole.some(Boolean) || problem.binary.some(Boolean)) return { kind: "whole needs linear", evaluations: spent };
  const evaluate = (x: number[]): ConstrainedValues | null => {
    const values = f(x);
    return values === null ? null : constrainedValues(problem, values, x);
  };
  const budget = { evaluations: limits.evaluations - spent, feasibility: limits.feasibility, objectiveTolerance: OBJECTIVE_TOLERANCE };
  const result = minimizeConstrained(evaluate, problem.start, budget, stopped);
  const evaluations = spent + result.evaluations;
  if (result.kind === "local") return { kind: "local", x: result.x, evaluations };
  return result.kind === "no number" ? { kind: "no number", evaluations } : notFound(result.kind, false, evaluations);
}

/** The problem solved: exactly when the model is linear, else by a local search. `now` is the clock the time limit reads. */
export function solveProblem(problem: SolveProblem, f: SidedModel, limits: SolveLimits, now: () => number): SolveResult {
  const started = now();
  const stopped = (): boolean => now() - started >= limits.timeMs;
  const check = linearModel((x) => f(x)?.outputs ?? null, problem.start);
  if (check.kind === "no number") return { kind: "no number", evaluations: check.evaluations };
  if (check.kind === "linear") return solveLinearModel(problem, check.model, check.evaluations, stopped);
  return solveNonlinear(problem, f, limits, stopped, check.evaluations);
}
