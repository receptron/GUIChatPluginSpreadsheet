// An Excel custom filter (`<customFilters>`) as a filter view's condition, and back: one or two `<customFilter>`s, each
// an operator named as Excel names it (`equal` when none is given) and a `val`, joined by `and="1"` or else by or.
// Pure.

import { CONDITION_OPERATORS, type ConditionOperator, type ConditionTest, type ViewCondition } from "./filterCondition";
import { attributesOf, isOn } from "./xlsxDataTableImport";
import { decodedCharacters } from "./xmlCodedCharacters";

/** Each operator under the name Excel's markup gives it. */
export const EXCEL_OPERATOR_NAMES: Readonly<Record<ConditionOperator, string>> = {
  "=": "equal",
  "<>": "notEqual",
  "<": "lessThan",
  "<=": "lessThanOrEqual",
  ">": "greaterThan",
  ">=": "greaterThanOrEqual",
};

const OPERATORS_BY_NAME: ReadonlyMap<string, ConditionOperator> = new Map(
  CONDITION_OPERATORS.map((operator): [string, ConditionOperator] => [EXCEL_OPERATOR_NAMES[operator], operator]),
);

/** One `<customFilter>`'s attributes as a test, or null when its operator is not one Excel writes. */
function customTest(attributes: string): ConditionTest | null {
  const read = attributesOf(attributes);
  const operator = OPERATORS_BY_NAME.get(read.get("operator") ?? EXCEL_OPERATOR_NAMES["="]);
  return operator === undefined ? null : { operator, value: decodedCharacters(read.get("val") ?? "") };
}

const MOST_TESTS = 2;

/** The condition of a `<customFilters>` with `attributes` holding the `<customFilter>`s `tests`, or null when it cannot be read. */
export function customFiltersCondition(attributes: string, tests: readonly { attributes: string }[]): ViewCondition | null {
  if (tests.length === 0 || tests.length > MOST_TESTS) return null;
  const [first, second] = tests.map(({ attributes: each }) => customTest(each));
  if (first === null || first === undefined || second === null) return null;
  const join = isOn(attributesOf(attributes).get("and")) ? "and" : "or";
  return { first, second: second === undefined ? null : { join, test: second } };
}
