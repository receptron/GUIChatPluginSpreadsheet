// A filter view's condition as the workbook writes it, `{ "operator": ">", "value": "20" }` with an optional second test
// under `and` or `or`, read into filterCondition.ts's form, or the reason it cannot be. A value may be written as a
// number, kept as its text. Pure.

import { isRecord } from "agentcalc/internal/guards";
import { CONDITION_OPERATORS, type ConditionJoin, type ConditionOperator, type ConditionTest, type ViewCondition } from "./filterCondition";

type Reading<T> = { value: T; problem: null } | { value: null; problem: string };

const shown = (value: unknown): string => JSON.stringify(value) ?? "missing";
const isOperator = (written: unknown): written is ConditionOperator => CONDITION_OPERATORS.some((operator) => operator === written);

function readTest(written: unknown): Reading<ConditionTest> {
  if (!isRecord(written)) return { value: null, problem: `condition ${shown(written)} is not { operator, value }` };
  const operator = written["operator"] ?? "=";
  if (!isOperator(operator)) return { value: null, problem: `condition operator ${shown(operator)} is not one of ${CONDITION_OPERATORS.join(" ")}` };
  const value = written["value"];
  if (typeof value === "number" && Number.isFinite(value)) return { value: { operator, value: String(value) }, problem: null };
  if (typeof value !== "string") return { value: null, problem: `condition value ${shown(value)} is not a text or a number` };
  return { value: { operator, value }, problem: null };
}

/** The second test of `written` under `and` or `or`, null when it has none. */
function readSecond(written: Record<string, unknown>): Reading<ViewCondition["second"]> {
  const joins = (["and", "or"] as const).filter((join) => written[join] !== undefined);
  const [join] = joins;
  if (join === undefined) return { value: null, problem: null };
  if (joins.length > 1) return { value: null, problem: `condition ${shown(written)} has both "and" and "or"` };
  const test = readTest(written[join]);
  return test.value === null ? test : { value: { join, test: test.value }, problem: null };
}

/** The condition `written`, or why it cannot be read. */
export function readCondition(written: unknown): Reading<ViewCondition> {
  if (!isRecord(written)) return { value: null, problem: `condition ${shown(written)} is not { operator, value }` };
  const first = readTest(written);
  if (first.value === null) return first;
  const second = readSecond(written);
  return second.problem === null ? { value: { first: first.value, second: second.value }, problem: null } : second;
}

const storedTest = ({ operator, value }: ConditionTest): Record<string, string> => ({ operator, value });

/** `condition` as the workbook writes it. */
export function storedCondition({ first, second }: ViewCondition): Record<string, unknown> {
  const join: Partial<Record<ConditionJoin, Record<string, string>>> = second === null ? {} : { [second.join]: storedTest(second.test) };
  return { ...storedTest(first), ...join };
}
