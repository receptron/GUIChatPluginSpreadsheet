// The formula a data validation rule tests, written for the top-left cell of its range as Excel writes a
// rule's formula; ruleTests.ts moves it to every other cell. TRUE (or a number other than zero) lets the
// value in; FALSE or an error refuses it. Pure.

import type { DataValidation, ListItem, ValidationBound, ValidationOperator } from "./dataValidation";
import { valueText } from "./ruleFormula";

const quoted = (text: string): string => `"${text.replaceAll('"', '""')}"`;
const itemText = (item: ListItem): string => (typeof item === "number" ? String(item) : quoted(item));

/** `subject` compared with the bounds as `operator` says; between includes both ends, as in Excel. */
function comparison(subject: string, operator: ValidationOperator, value: ValidationBound, value2: ValidationBound | undefined): string {
  const [low, high] = [valueText(value), valueText(value2 ?? value)];
  if (operator === "between") return `AND(${subject}>=${low},${subject}<=${high})`;
  if (operator === "notBetween") return `OR(${subject}<${low},${subject}>${high})`;
  return `${subject}${operator}${low}`;
}

/** Whether `ref` matches a cell of `source`; a blank or an error there is no choice, as in the dropdown, though a blank equals 0 in a comparison. */
const sourceTest = (ref: string, source: string): string => `SUMPRODUCT(IFERROR((${ref}=${source})*(${source}<>""),0))>0`;

/** The test of the rule's kind on `ref`, without the blank rule. A list compares with `=`, which ignores case and wildcards, as Excel's list does. */
function kindTest(rule: DataValidation, ref: string): string {
  switch (rule.type) {
    case "list":
      return "source" in rule ? sourceTest(ref, rule.source) : `OR(${ref}={${rule.values.map(itemText).join(",")}})`;
    case "checkbox":
      return `ISLOGICAL(${ref})`;
    case "wholeNumber":
      return `IF(ISNUMBER(${ref}),AND(${ref}=INT(${ref}),${comparison(ref, rule.operator, rule.value, rule.value2)}),FALSE)`;
    case "decimal":
    case "date":
      return `IF(ISNUMBER(${ref}),${comparison(ref, rule.operator, rule.value, rule.value2)},FALSE)`;
    case "textLength":
      return comparison(`LEN(${ref})`, rule.operator, rule.value, rule.value2);
    case "custom":
      return rule.formula.replace(/^=/, "");
  }
}

/**
 * The formula rule `rule` tests, written for its top-left cell `ref`. A blank passes when the rule allows
 * blanks and is refused when it does not, since a blank equals 0 and "" in a comparison; only a custom
 * formula is left to decide about a blank itself.
 */
export function validationFormula(rule: DataValidation, ref: string): string {
  const test = kindTest(rule, ref);
  if (rule.allowBlank) return `=IF(ISBLANK(${ref}),TRUE,${test})`;
  return rule.type === "custom" ? `=${test}` : `=IF(ISBLANK(${ref}),FALSE,${test})`;
}
