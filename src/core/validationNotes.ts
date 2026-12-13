// What the reply says about a workbook's data validation: rules that could not be read (the card and the
// Excel download leave them out, so a misspelt type is otherwise invisible), and cells whose value already
// breaks the rule that applies to them, which an agent should fix or a person should know about.

import { calculateSheet, type SheetData } from "agentcalc/internal/index";
import { calculateWith, type CustomFunctionSet } from "agentcalc/internal/customFunctions";
import { indexToColumn } from "agentcalc/internal/parser";
import { ERROR_SAMPLES } from "./listedFew";
import { extentOf } from "./conditionalLooks";
import { readValidations, type DataValidation } from "./dataValidation";
import { cut, valueText } from "./explainText";
import type { SheetCalculation } from "./ruleTests";
import { sampleList, type StyleProblems } from "./styleProblems";
import type { SpreadsheetSheet } from "./types";
import { brokenCells } from "./validationTests";
import { calculatedWorkbook } from "./workbookCells";

const rowsOf = (sheet: SpreadsheetSheet): number => (Array.isArray(sheet.data) ? sheet.data.length : 0);

const sampled = (found: string[]): StyleProblems => ({ count: found.length, samples: found.slice(0, ERROR_SAMPLES) });

/** Every rule left out, sheet by sheet: `S: rule 2: type "dropdown" is not one of …`. */
export function validationProblems(sheets: SpreadsheetSheet[]): StyleProblems {
  return sampled(sheets.flatMap((sheet) => readValidations(sheet.validations, rowsOf(sheet)).problems.map((problem) => `${cut(sheet.name)}: ${problem}`)));
}

/** The reply's sentence about them, or "" when there are none. */
export function validationProblemsNote(found: StyleProblems): string {
  return found.count === 0 ? "" : ` ${found.count} data validation rule(s) could not be read and do not apply: ${sampleList(found)}.`;
}

/** What a rule allows, as written: `wholeNumber between 0 and 10`. */
function ruleText(rule: DataValidation): string {
  if (rule.type === "list") return `list ${"source" in rule ? rule.source : rule.values.map((item) => JSON.stringify(item)).join(", ")}`;
  if (rule.type === "checkbox") return "checkbox: TRUE or FALSE";
  if (rule.type === "custom") return `custom ${rule.formula}`;
  const bounds = rule.value2 === undefined ? `${rule.value}` : `${rule.value} and ${rule.value2}`;
  return `${rule.type} ${rule.operator} ${bounds}`;
}

/** A rule as the reply names it, what it allows cut short: `rule 2 (wholeNumber between 0 and 10)`. */
const ruleName = (rule: DataValidation): string => `rule ${rule.number} (${cut(ruleText(rule))})`;

/** The cells of one sheet holding a value its rules refuse, each as the reply names it. */
function brokenInSheet(sheet: SpreadsheetSheet, values: unknown[][], sheets: SheetData[], calculate: SheetCalculation): string[] {
  const { validations } = readValidations(sheet.validations, rowsOf(sheet));
  const from = { sheetName: sheet.name, sheets, extent: extentOf(values) };
  return brokenCells(validations, from, calculate).flatMap(({ row, col, rule }) => {
    const broken = validations[rule];
    const value = cut(valueText(values[row]?.[col]));
    return broken ? [`${cut(sheet.name)}!${indexToColumn(col)}${row + 1} = ${value}, which ${ruleName(broken)} refuses`] : [];
  });
}

/** Every cell holding a value its rule refuses, sheet by sheet: `S!B3 = 1.5, which rule 1 (wholeNumber between 0 and 10) refuses`. */
export function brokenValidations(sheets: SpreadsheetSheet[], functions: CustomFunctionSet): StyleProblems {
  if (!sheets.some((sheet) => sheet.validations !== undefined)) return sampled([]);
  const workbook = calculatedWorkbook(sheets, functions);
  const calculate: SheetCalculation = (scratch, all) => calculateWith(functions, () => calculateSheet(scratch, all, { skipFormatting: true }).data);
  return sampled(sheets.flatMap((sheet, index) => brokenInSheet(sheet, workbook.calculated[index] ?? [], workbook.engineSheets, calculate)));
}

/** The reply's sentence about them, or "" when there are none. */
export function brokenValidationsNote(found: StyleProblems): string {
  return found.count === 0 ? "" : ` ${found.count} cell(s) hold a value their data validation refuses: ${sampleList(found)}.`;
}
