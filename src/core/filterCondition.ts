// A filter view's condition on a column, as Excel's custom AutoFilter matches a cell: a criterion that reads as a
// number compares with numbers, any other with texts, case ignored, `*` and `?` wildcards on `=` and `<>`. A cell of
// the other kind meets only `<>`. A blank cell or an empty text is equal to a criterion of spaces only (Excel's "non
// blanks" is `<> " "`) and meets no ordering. A logical or an error meets only `<>`. Pure.

import { compareText } from "agentcalc/internal/textCollation";
import { composedCharacterFold, hasWildcard, unescapedPattern, wildcardMatcher } from "agentcalc/internal/textFold";

export const CONDITION_OPERATORS = ["=", "<>", "<", "<=", ">", ">="] as const;

export type ConditionOperator = (typeof CONDITION_OPERATORS)[number];

export interface ConditionTest {
  operator: ConditionOperator;
  /** The criterion as written: a number such as `20`, or a text. */
  value: string;
}

export type ConditionJoin = "and" | "or";

export interface ViewCondition {
  first: ConditionTest;
  /** A second test and how it joins the first, or null. */
  second: { join: ConditionJoin; test: ConditionTest } | null;
}

const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;

/** The number a criterion reads as, or null for a text criterion. */
export function criterionNumber(value: string): number | null {
  const trimmed = value.trim();
  if (!NUMBER.test(trimmed)) return null;
  const number = Number(trimmed);
  return Number.isFinite(number) ? number : null;
}

type CellKind = { kind: "number"; number: number } | { kind: "text"; text: string } | { kind: "blank" } | { kind: "other" };

function cellKind(value: unknown): CellKind {
  if (value === null || value === undefined || value === "") return { kind: "blank" };
  if (typeof value === "number") return Number.isFinite(value) ? { kind: "number", number: value } : { kind: "other" };
  return typeof value === "string" ? { kind: "text", text: value } : { kind: "other" };
}

/** Whether `order`, the sign of a comparison, meets an ordering operator. */
function ordered(operator: ConditionOperator, order: number): boolean {
  if (operator === "<") return order < 0;
  if (operator === "<=") return order <= 0;
  if (operator === ">") return order > 0;
  return operator === ">=" ? order >= 0 : order === 0;
}

const isEquality = (operator: ConditionOperator): boolean => operator === "=" || operator === "<>";

/** Whether a text equals the criterion `pattern`, wildcards read. */
function textEquals(text: string, pattern: string): boolean {
  if (hasWildcard(pattern)) return wildcardMatcher(pattern, composedCharacterFold)(text);
  return compareText(text, unescapedPattern(pattern)) === 0;
}

/** Whether `cell` meets `test` read as `=` or an ordering, before `<>` turns `=` round. */
function meetsDirect(test: ConditionTest, cell: CellKind): boolean {
  const number = criterionNumber(test.value);
  if (number !== null) return cell.kind === "number" && ordered(test.operator, Math.sign(cell.number - number));
  if (cell.kind === "blank") return isEquality(test.operator) && test.value.trim() === "";
  if (cell.kind !== "text") return false;
  if (isEquality(test.operator)) return textEquals(cell.text, test.value);
  return ordered(test.operator, compareText(cell.text, test.value));
}

/** Whether the calculated cell `value` meets one test. */
export function meetsTest(test: ConditionTest, value: unknown): boolean {
  const met = meetsDirect(test, cellKind(value));
  return test.operator === "<>" ? !met : met;
}

/** Whether the calculated cell `value` meets `condition`. */
export function meetsCondition({ first, second }: ViewCondition, value: unknown): boolean {
  const met = meetsTest(first, value);
  if (second === null) return met;
  return second.join === "and" ? met && meetsTest(second.test, value) : met || meetsTest(second.test, value);
}
