// An asked-for audit's further findings as the reply writes them: Excel's rules for unlocked formula
// cells, calculated-column exceptions and two-digit-year text dates, then constants written into a run
// of formulas and volatile calls, to review. Pure.

import { indexToColumn } from "agentcalc/internal/parser";
import { FORMULA_QUOTE_LIMIT } from "./calculationErrors";
import { cutText } from "./cutText";
import type { AuditReview } from "./auditReview";
import type { ColumnException } from "./calculatedColumns";
import type { GridCell } from "./formulaPattern";
import type { PatternConstant } from "./patternConstants";
import { listedFew } from "./listedFew";

const at = ({ row, col }: GridCell): string => `${indexToColumn(col)}${row + 1}`;
const quoted = (formula: string): string => cutText(formula, FORMULA_QUOTE_LIMIT);
const andJoined = (items: readonly string[]): string => (items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items.at(-1) ?? ""}`);

function exceptionText(found: ColumnException, prefix: string): string {
  const column = `${cutText(found.table)}[${cutText(found.column)}]`;
  const own = found.written === null ? "holds a value" : `${quoted(found.written)} differs`;
  return `${prefix}${at(found.cell)} ${own} in the calculated column ${column}, whose formula gives ${quoted(found.expected)} here`;
}

const constantText = (found: PatternConstant, prefix: string): string =>
  `${prefix}${at(found.first)}:${at(found.last)} write${found.constants.length === 1 ? " the constant" : " the constants"} ${andJoined(found.constants)} into each formula (${quoted(found.formula)}); move ${found.constants.length === 1 ? "it" : "them"} to an input cell`;

/** How many cells a volatile function's phrase names; the rest are counted. */
const VOLATILE_CELLS = 5;

/** One phrase for each volatile function, naming the cells that call it, in the order the functions first appear. */
function volatileTexts(volatile: AuditReview["volatile"], prefix: string): string[] {
  const names = [...new Set(volatile.flatMap((found) => found.names))];
  return names.map((name) => {
    const cells = volatile.filter((found) => found.names.includes(name)).map(({ cell }) => `${prefix}${at(cell)}`);
    return `${name} (volatile: recalculated at every change) is called in ${listedFew(cells, ", ", VOLATILE_CELLS)}`;
  });
}

/** Each further finding of a sheet as a phrase, its cells named with `prefix`. */
export const reviewTexts = (review: AuditReview, prefix: string): string[] => [
  ...review.tableExceptions.map((found) => exceptionText(found, prefix)),
  ...review.textDates.map(
    ({ cell, text }) => `${prefix}${at(cell)} holds the text date "${cutText(text)}", whose two-digit year a formula may read in the wrong century`,
  ),
  ...review.unlocked.map((cell) => `${prefix}${at(cell)} holds a formula but is unlocked on this protected sheet`),
  ...review.constants.map((found) => constantText(found, prefix)),
  ...volatileTexts(review.volatile, prefix),
];
