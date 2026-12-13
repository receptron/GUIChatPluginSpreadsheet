// A local minimum of an objective under constraints, for a model that is not linear: an augmented
// Lagrangian outer loop (multipliers and a penalty that grows while the constraints stay violated)
// around a Nelder–Mead search. Values only, no derivatives; deterministic.

import { nelderMead } from "agentcalc/internal/functions/nelder-mead-math";

/** The objective and the constraints at one point: each inequality ≤ 0, each equality = 0. Null when any is no number. */
export interface ConstrainedValues {
  objective: number;
  inequalities: number[];
  equalities: number[];
  /** Each constraint's size, the scale its violation is measured against; 1 when absent. */
  sizes?: { inequalities: number[]; equalities: number[] };
}

export interface ConstrainedLimits {
  evaluations: number;
  /** A constraint counts as met when violated by at most this, relative to the size of its sides. */
  feasibility: number;
  /** The outer loop stops once a round moves the objective by at most this, relative to its size. */
  objectiveTolerance: number;
}

export type ConstrainedResult =
  | { kind: "local"; x: number[]; values: ConstrainedValues; evaluations: number }
  | { kind: "infeasible"; x: number[]; violation: number; evaluations: number }
  | { kind: "no number"; evaluations: number }
  | { kind: "limit"; x: number[]; violation: number; evaluations: number };

/** The penalty's first weight, how much it grows when a round does not cut the violation enough, and by how much it must cut it. */
const FIRST_PENALTY = 10;
const PENALTY_GROWTH = 10;
const REQUIRED_CUT = 0.25;
const OUTER_ROUNDS = 30;
/** Nelder–Mead's tolerances inside each round, on values and on points. */
const INNER_VALUE_TOLERANCE = 1e-12;
const INNER_POINT_TOLERANCE = 1e-9;
/** Each round may spend this many calculations per variable, plus one, so no round takes the whole budget. */
const ROUND_EVALUATIONS_PER_VARIABLE = 400;
/** Each round ends by calculating its point once more; its search leaves room for that. */
const ROUND_END_EVALUATION = 1;

interface Multipliers {
  inequalities: number[];
  equalities: number[];
  penalty: number;
}

/** The largest amount by which any inequality is above 0 or any equality away from 0. */
const largestBreach = (inequalities: number[], equalities: number[]): number =>
  Math.max(0, ...inequalities.map((value) => Math.max(0, value)), ...equalities.map(Math.abs));

/** The largest violation of any constraint, in units of the constraint's own value: what the penalty works on. */
const rawViolation = (values: ConstrainedValues): number => largestBreach(values.inequalities, values.equalities);

/** The largest violation of any constraint relative to its size: what decides whether the constraints are met. */
export const violation = ({ inequalities, equalities, sizes }: ConstrainedValues): number =>
  largestBreach(
    inequalities.map((value, index) => value / (sizes?.inequalities[index] ?? 1)),
    equalities.map((value, index) => value / (sizes?.equalities[index] ?? 1)),
  );

/** The augmented Lagrangian of the values for the multipliers: the objective plus what the constraints add. */
function lagrangian(values: ConstrainedValues, multipliers: Multipliers): number {
  const { penalty } = multipliers;
  const inequality = values.inequalities.reduce((total, g, index) => {
    const lambda = multipliers.inequalities[index] ?? 0;
    return total + (penalty / 2) * Math.max(0, g + lambda / penalty) ** 2 - lambda ** 2 / (2 * penalty);
  }, 0);
  const equality = values.equalities.reduce((total, h, index) => total + (multipliers.equalities[index] ?? 0) * h + (penalty / 2) * h ** 2, 0);
  return values.objective + inequality + equality;
}

/** The multipliers after a round that ended at `values`, the penalty raised when the violation was not cut enough. */
function updated(multipliers: Multipliers, values: ConstrainedValues, previousViolation: number): Multipliers {
  const { penalty } = multipliers;
  return {
    inequalities: values.inequalities.map((g, index) => Math.max(0, (multipliers.inequalities[index] ?? 0) + penalty * g)),
    equalities: values.equalities.map((h, index) => (multipliers.equalities[index] ?? 0) + penalty * h),
    penalty: rawViolation(values) > REQUIRED_CUT * previousViolation ? penalty * PENALTY_GROWTH : penalty,
  };
}

/** What the loop carries from round to round. */
interface Round {
  x: number[];
  values: ConstrainedValues | null;
  multipliers: Multipliers;
  evaluations: number;
}

/** One round: a Nelder–Mead search of the Lagrangian from the round's point, with what calculations are left. */
function nextRound(round: Round, evaluate: (x: number[]) => ConstrainedValues | null, limits: ConstrainedLimits, stopped: () => boolean): Round {
  const remaining = Math.min(limits.evaluations - round.evaluations - ROUND_END_EVALUATION, ROUND_EVALUATIONS_PER_VARIABLE * (round.x.length + 1));
  const merit = (x: number[]): number => {
    const values = evaluate(x);
    return values === null ? Number.POSITIVE_INFINITY : lagrangian(values, round.multipliers);
  };
  const search = nelderMead(merit, round.x, { evaluations: remaining, valueTolerance: INNER_VALUE_TOLERANCE, pointTolerance: INNER_POINT_TOLERANCE }, stopped);
  const values = evaluate(search.x);
  const multipliers =
    values === null ? round.multipliers : updated(round.multipliers, values, round.values === null ? Number.POSITIVE_INFINITY : rawViolation(round.values));
  return { x: search.x, values, multipliers, evaluations: round.evaluations + search.evaluations + ROUND_END_EVALUATION };
}

/** Whether two rounds' ends are the same answer: both feasible and the objective settled. */
function settled(before: ConstrainedValues | null, after: ConstrainedValues | null, limits: ConstrainedLimits): boolean {
  if (before === null || after === null || violation(after) > limits.feasibility) return false;
  return Math.abs(after.objective - before.objective) <= limits.objectiveTolerance * Math.max(1, Math.abs(after.objective));
}

/** A local minimum of the objective from `start` with the constraints met, or why none was found. */
export function minimizeConstrained(
  evaluate: (x: number[]) => ConstrainedValues | null,
  start: number[],
  limits: ConstrainedLimits,
  stopped: () => boolean = () => false,
): ConstrainedResult {
  const first = evaluate(start);
  const initial: Round = { x: start, values: first, multipliers: { inequalities: [], equalities: [], penalty: FIRST_PENALTY }, evaluations: 1 };
  const state = { round: initial, done: false };
  for (let index = 0; index < OUTER_ROUNDS && !state.done && state.round.evaluations < limits.evaluations && !stopped(); index += 1) {
    const next = nextRound(state.round, evaluate, limits, stopped);
    state.done = settled(state.round.values, next.values, limits);
    state.round = next;
  }
  return resultOf(state.round, state.done, limits);
}

/** The loop's last round as a result. */
function resultOf(round: Round, done: boolean, limits: ConstrainedLimits): ConstrainedResult {
  const { x, values, evaluations } = round;
  if (values === null) return { kind: "no number", evaluations };
  if (violation(values) <= limits.feasibility) return done ? { kind: "local", x, values, evaluations } : { kind: "limit", x, violation: 0, evaluations };
  return done || evaluations < limits.evaluations
    ? { kind: "infeasible", x, violation: violation(values), evaluations }
    : { kind: "limit", x, violation: violation(values), evaluations };
}
