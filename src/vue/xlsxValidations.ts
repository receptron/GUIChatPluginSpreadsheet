/**
 * Data validation written into an .xlsx package SheetJS made, which writes none: each sheet's rules
 * become a `<dataValidations>` list in CT_Worksheet's place, each rule with Excel's own type, operator,
 * error style and messages. A checkbox becomes a TRUE/FALSE list (Excel's checkbox is a cell format, not a
 * rule). A rule Excel could not read (a formula it lacks, a list item with a comma, a list longer than
 * Excel's limit) is left out of the file; the card still applies it. Pure: XML text in, XML text out.
 */

import type { DataValidation, ListItem, ValidationBound } from "../core/dataValidation";
import { indexToColumn } from "../engine/parser";
import { escapeHtml } from "./htmlText";
import { excelStoredFormula } from "./xlsxFormula";

const OPERATORS: Readonly<Record<string, string>> = {
  notBetween: "notBetween",
  "=": "equal",
  "<>": "notEqual",
  ">": "greaterThan",
  ">=": "greaterThanOrEqual",
  "<": "lessThan",
  "<=": "lessThanOrEqual",
};
const TYPES: Readonly<Record<DataValidation["type"], string>> = {
  list: "list",
  checkbox: "list",
  wholeNumber: "whole",
  decimal: "decimal",
  date: "date",
  textLength: "textLength",
  custom: "custom",
};
// Excel's limit on a list written into the rule itself, quotes left out.
const EXCEL_LIST_CHARACTERS = 255;
// Where a sheet's data validation goes: before the first of these that SheetJS wrote (CT_Worksheet's order).
const AFTER_VALIDATIONS =
  /<(?:hyperlinks|printOptions|pageMargins|pageSetup|headerFooter|rowBreaks|colBreaks|customProperties|cellWatches|ignoredErrors|smartTags|drawing|legacyDrawing|legacyDrawingHF|picture|oleObjects|controls|webPublishItems|tableParts|extLst)\b|<\/worksheet>/;

/** A list written into the rule (`"Low,Base,High"`); null when Excel could not hold it. */
function listFormula(items: readonly ListItem[]): string | null {
  const joined = items.map(String).join(",");
  const fits = items.every((item) => typeof item === "number" || !/[,"]/.test(item)) && joined.length <= EXCEL_LIST_CHARACTERS;
  return fits ? `"${joined}"` : null;
}

/** A bound as a rule formula: a number, or the formula as Excel stores it; null when Excel could not read it. */
const boundFormula = (bound: ValidationBound): string | null => (typeof bound === "number" ? String(bound) : excelStoredFormula(bound));

/** The rule's formula1 and formula2; null when Excel could not read one. */
function formulasOf(rule: DataValidation): string[] | null {
  if (rule.type === "checkbox") return ['"TRUE,FALSE"'];
  if (rule.type === "list") {
    const formula = "source" in rule ? excelStoredFormula(`=${rule.source}`) : listFormula(rule.values);
    return formula === null ? null : [formula];
  }
  if (rule.type === "custom") {
    const formula = excelStoredFormula(rule.formula);
    return formula === null ? null : [formula];
  }
  const bounds = [rule.value, ...(rule.value2 === undefined ? [] : [rule.value2])].map(boundFormula);
  return bounds.every((bound) => bound !== null) ? bounds.filter((bound) => bound !== null) : null;
}

const sqrefOf = ({ area }: DataValidation): string => {
  const [start, end] = [`${indexToColumn(area.left)}${area.top + 1}`, `${indexToColumn(area.right)}${area.bottom + 1}`];
  return start === end ? start : `${start}:${end}`;
};

/** The rule's attributes, in CT_DataValidation's order. */
function attributesOf(rule: DataValidation): string {
  const operator = "operator" in rule ? OPERATORS[rule.operator] : undefined;
  const parts = [
    `type="${TYPES[rule.type]}"`,
    rule.reject ? "" : 'errorStyle="warning"',
    operator === undefined ? "" : `operator="${operator}"`,
    rule.allowBlank ? 'allowBlank="1"' : "",
    'showInputMessage="1" showErrorMessage="1"',
    rule.error === undefined ? "" : `error="${escapeHtml(rule.error)}"`,
    rule.message === undefined ? "" : `prompt="${escapeHtml(rule.message)}"`,
    `sqref="${sqrefOf(rule)}"`,
  ];
  return parts.filter((part) => part !== "").join(" ");
}

/** One rule as a `<dataValidation>`; null when Excel could not read it. */
export function validationXml(rule: DataValidation): string | null {
  const formulas = formulasOf(rule);
  if (formulas === null) return null;
  const body = formulas.map((formula, index) => `<formula${index + 1}>${escapeHtml(formula)}</formula${index + 1}>`).join("");
  return `<dataValidation ${attributesOf(rule)}>${body}</dataValidation>`;
}

/** `sheetXml` with `rules` written, in their order; unchanged when none can be. */
export function withValidationsXml(sheetXml: string, rules: readonly DataValidation[]): string {
  const written = rules.flatMap((rule) => validationXml(rule) ?? []);
  if (written.length === 0) return sheetXml;
  const at = AFTER_VALIDATIONS.exec(sheetXml)?.index ?? sheetXml.length;
  return `${sheetXml.slice(0, at)}<dataValidations count="${written.length}">${written.join("")}</dataValidations>${sheetXml.slice(at)}`;
}
