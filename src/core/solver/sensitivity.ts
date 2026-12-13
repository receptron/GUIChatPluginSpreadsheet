// A linear optimum's prices read back onto the model: each constraint's shadow price and each
// variable's reduced cost, in the objective's own units, as Excel's Sensitivity Report gives them.

import type { LinearPrices } from "agentcalc/internal/functions/simplex-math";
import type { SolveGoal } from "./solveGoal";

/** Each constraint's shadow price (the objective's change per unit its right side rises) and each variable's reduced cost
 *  (its change per unit the variable is forced up from the bound it sits at). */
export interface Sensitivity {
  shadowPrices: number[];
  reducedCosts: number[];
}

/** Why a model has no sensitivity report, as Excel's Solver says of the same cases. */
export type NoSensitivity = "whole" | "value goal";

/** The program's prices as the model's: the first `constraints` rows, each variable's first column, negated when minimising. */
export function sensitivityOf(goal: SolveGoal, prices: LinearPrices, constraints: number, columns: number[][]): Sensitivity {
  const sign = goal === "min" ? -1 : 1;
  const signed = (price: number): number => (price === 0 ? 0 : sign * price);
  return {
    shadowPrices: prices.rows.slice(0, constraints).map(signed),
    reducedCosts: columns.map((weights) => signed(prices.variables[weights.indexOf(1)] ?? 0)),
  };
}
