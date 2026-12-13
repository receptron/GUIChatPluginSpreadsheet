// A sheet's range rules (conditional formats, data validation) with their formulas (`formula` and a list's
// `source`, and `value` / `value2` written with `=`) rewritten by a formula rule, as a sheet rename or delete
// rewrites a cell's formula. Pure.

import { isRecord } from "agentcalc/internal/guards";

/** The fields of a rule that hold a formula. */
export type FormulaKey = "formula" | "value" | "value2" | "source";
export const FORMULA_KEYS: readonly FormulaKey[] = ["formula", "value", "value2"];
/** A data validation rule's: a list's `source` is a range, written with `=` or without. */
export const VALIDATION_FORMULA_KEYS: readonly FormulaKey[] = [...FORMULA_KEYS, "source"];
// Fields that are a formula even without `=`; a bound without one is a value.
const ALWAYS_FORMULA: ReadonlySet<FormulaKey> = new Set(["formula", "source"]);

/** A rule's formula text rewritten; text not written as a formula, and a value that is no formula, kept as it is. */
export function rewrittenFormula(raw: unknown, key: FormulaKey, rewrite: (formula: string) => string): unknown {
  if (typeof raw !== "string") return raw;
  const written = raw.startsWith("=");
  if (!written && !ALWAYS_FORMULA.has(key)) return raw;
  const rewritten = rewrite(`=${raw.replace(/^=/, "")}`);
  return written ? rewritten : rewritten.slice(1);
}

/** One rule with its formulas rewritten; an entry that is not an object kept as it is. */
function rewrittenRule(rule: unknown, rewrite: (formula: string) => string, keys: readonly FormulaKey[]): unknown {
  if (!isRecord(rule)) return rule;
  const formulas = keys.filter((key) => key in rule).map((key) => [key, rewrittenFormula(rule[key], key, rewrite)]);
  return { ...rule, ...Object.fromEntries(formulas) };
}

/** `raw` (a sheet's `conditionalFormats`, or with `keys` its `validations`) with every rule formula rewritten; anything not a list kept as it is. */
export function withRuleFormulasRewritten(raw: unknown, rewrite: (formula: string) => string, keys: readonly FormulaKey[] = FORMULA_KEYS): unknown {
  return Array.isArray(raw) ? raw.map((rule) => rewrittenRule(rule, rewrite, keys)) : raw;
}
