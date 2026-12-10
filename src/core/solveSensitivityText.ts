// The sentence a solve's reply adds when the agent asked for sensitivity: each constraint row binding
// or with its slack, its shadow price, and each changing cell's reduced cost, as Excel's Answer and
// Sensitivity reports give them; or why the model has none.

import type { NoSensitivity, Sensitivity } from "./solver/sensitivity";

/** One constraint row at the optimum: how it is written, whether it holds with equality, and the gap between its sides. */
export interface RowAtOptimum {
  written: string;
  binding: boolean;
  slack: number;
}

/** Prices are given to this many significant digits, so rounding in the last places of a pivot does not show. */
const PRICE_DIGITS = 12;
/** A price closer to zero than this is the simplex's rounding, given as 0: the simplex's own tolerance. */
const PRICE_ZERO = 1e-9;

/** A price or slack as the reply writes it: rounded to PRICE_DIGITS, and 0 when within PRICE_ZERO of it. */
export const priceText = (value: number): string => (Math.abs(value) < PRICE_ZERO ? "0" : String(Number(value.toPrecision(PRICE_DIGITS))));

const MEANING =
  "a shadow price is the objective's change per unit a constraint's right side rises; a reduced cost, per unit a changing cell is forced up from the bound it sits at";

const NONE: Record<NoSensitivity | "not linear", string> = {
  whole: "No sensitivity report: int and bin cells leave no prices to report, as in Excel's Solver.",
  "value goal": 'No sensitivity report for the goal "value": the objective is held at a value, so there is nothing to price.',
  "not linear": "No sensitivity report: the model is not linear, so it has no single price per unit.",
};

const rowText = (row: RowAtOptimum, price: number): string =>
  `${row.written} ${row.binding ? "binding" : `slack ${priceText(row.slack)}`}, shadow price ${priceText(price)}`;

/** The sentence: each row and its price, then each changing cell's reduced cost; or why there are none. */
export function sensitivityText(rows: RowAtOptimum[], changing: string[], sensitivity: Sensitivity | NoSensitivity | "not linear"): string {
  if (typeof sensitivity === "string") return NONE[sensitivity];
  const rowParts = rows.map((row, index) => rowText(row, sensitivity.shadowPrices[index] ?? 0));
  const costs = changing.map((name, index) => `${name} ${priceText(sensitivity.reducedCosts[index] ?? 0)}`).join(", ");
  return `Sensitivity (${MEANING}): ${[...rowParts, `reduced costs ${costs}`].join("; ")}.`;
}
