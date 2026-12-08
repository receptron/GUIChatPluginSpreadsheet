// A sheet's conditional formats with their formulas (`formula`, and `value` / `value2` written with `=`)
// rewritten by a formula rule, as a sheet rename or delete rewrites a cell's formula. Pure.

import { isRecord } from "../engine/guards";

/** The fields of a rule that hold a formula. */
export type FormulaKey = "formula" | "value" | "value2";
export const FORMULA_KEYS: readonly FormulaKey[] = ["formula", "value", "value2"];

/** A rule's formula text rewritten; text not written as a formula, and a value that is no formula, kept as it is. */
export function rewrittenFormula(raw: unknown, key: FormulaKey, rewrite: (formula: string) => string): unknown {
  if (typeof raw !== "string") return raw;
  const written = raw.startsWith("=");
  if (!written && key !== "formula") return raw;
  const rewritten = rewrite(`=${raw.replace(/^=/, "")}`);
  return written ? rewritten : rewritten.slice(1);
}

/** One rule with its formulas rewritten; an entry that is not an object kept as it is. */
function rewrittenRule(rule: unknown, rewrite: (formula: string) => string): unknown {
  if (!isRecord(rule)) return rule;
  const formulas = FORMULA_KEYS.filter((key) => key in rule).map((key) => [key, rewrittenFormula(rule[key], key, rewrite)]);
  return { ...rule, ...Object.fromEntries(formulas) };
}

/** `raw` (a sheet's `conditionalFormats`) with every rule formula rewritten; anything not a list kept as it is. */
export function withRuleFormulasRewritten(raw: unknown, rewrite: (formula: string) => string): unknown {
  return Array.isArray(raw) ? raw.map((rule) => rewrittenRule(rule, rewrite)) : raw;
}
