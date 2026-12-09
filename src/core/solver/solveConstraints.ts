// A Solver constraint as an agent writes it: `Model!E1 <= 100`, `Inputs!B1:B3 >= 0`,
// `Model!E2 = Model!F2`, `Inputs!B1 int`, `Inputs!B2:B4 bin`. Read into its parts, or a sentence
// saying why it cannot be read.

import { cutText } from "../cutText";
import type { Comparison } from "./solveProblem";

/** The right side of a comparison: a number, or the cell or range it is compared with. */
export type ConstraintSide = { number: number } | { reference: string };

export type ParsedConstraint = { left: string; op: Comparison; right: ConstraintSide } | { left: string; kind: "int" | "bin" };

const COMPARISON = /^([^<>=]+?)\s*(<=|>=|=)\s*([^<>=].*)$/;
const KIND = /^(.+?)\s+(int|integer|bin|binary)$/i;
/** How a constraint is written, for the sentence about one that cannot be read. */
const CONSTRAINT_SHAPES = '"Model!E1 <= 100", "Inputs!B1:B3 >= 0", "Model!E2 = Model!F2", "Inputs!B1 int" or "Inputs!B2 bin"';

const isComparison = (text: string): text is Comparison => text === "<=" || text === ">=" || text === "=";

/** The right side read as a number when it is one, else as a reference. */
function sideOf(text: string): ConstraintSide {
  const number = Number(text);
  return text !== "" && Number.isFinite(number) ? { number } : { reference: text };
}

/** The constraint's parts, or why it cannot be read. */
export function parseConstraint(written: string): ParsedConstraint | string {
  const text = written.trim();
  const kind = KIND.exec(text);
  if (kind) return { left: (kind[1] ?? "").trim(), kind: (kind[2] ?? "").toLowerCase().startsWith("int") ? "int" : "bin" };
  const comparison = COMPARISON.exec(text);
  const op = comparison?.[2] ?? "";
  if (!comparison || !isComparison(op)) return `"${cutText(text)}" is not a constraint such as ${CONSTRAINT_SHAPES}`;
  return { left: (comparison[1] ?? "").trim(), op, right: sideOf((comparison[3] ?? "").trim()) };
}
