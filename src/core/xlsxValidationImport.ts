// An opened worksheet's data validation: each `<dataValidation>` of its markup as the sheet's `validations`
// (dataValidation.ts reads them), one rule per range of its sqref, Excel's types, operators, error style and
// messages turned back into a rule's fields; a rule this workbook cannot hold is named with why. Pure: the markup in.

import { attributesOf, decodedXml, isOn } from "./xlsxDataTableImport";
import { elementsOf } from "./xmlElements";
import { plainXmlMarkup } from "./xmlLexical";
import { formulaFor, ORIGIN_UNSETTLED_REASON, originsAgree, rangesCut, ruleRanges, type RuleRange } from "./xlsxRuleRanges";
import { unmetered, type WorkMeter } from "agentcalc/internal/workMeter";
import { readValidations } from "./dataValidation";
import { readerRefusal, type RulesRead } from "./xlsxRuleCheck";
import { EXCEL_ROWS } from "./sheetLayout";

/** Excel's limit on a list written into the rule itself, quotes left out. */
export const EXCEL_LIST_CHARACTERS = 255;

/** The most validation rules a sheet takes from a file; the rest are named in the reply. */
const MAX_XLSX_VALIDATIONS = 1_000;

/** The most `<dataValidation>`s read from a sheet; past it the sheet keeps none. */
export const MAX_XLSX_VALIDATIONS_READ = 4 * MAX_XLSX_VALIDATIONS;

/** An Excel stored formula (without `=`) as this engine reads it (with `=`), or null when it cannot be read here. */
export type FormulaReader = (stored: string) => string | null;

/** A rule not kept: its sqref as written and why. */
export interface RuleNotKept {
  range: string;
  reason: string;
}

export interface SheetValidations {
  validations: Record<string, unknown>[];
  notKept: RuleNotKept[];
  /** The read limit, set only when the sheet holds more rules than it: then none is kept or named. */
  readLimit?: number;
}

const BOUNDED: Readonly<Record<string, string>> = { whole: "wholeNumber", decimal: "decimal", date: "date", textLength: "textLength" };
const OPERATORS: Readonly<Record<string, string>> = {
  between: "between",
  notBetween: "notBetween",
  equal: "=",
  notEqual: "<>",
  greaterThan: ">",
  greaterThanOrEqual: ">=",
  lessThan: "<",
  lessThanOrEqual: "<=",
};
const CHECKBOX_LIST = '"TRUE,FALSE"';
const UNREADABLE_FORMULA = "its formula cannot be read here";

type Kind = { fields: Record<string, unknown> } | { reason: string };

const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;

/** A list item as written into the rule: a number when it reads as one and writes back the same, else text. */
const listItem = (item: string): string | number => (NUMBER.test(item) && String(Number(item)) === item ? Number(item) : item);

/** A bound: a number as written, or a formula. */
function boundOf(stored: string, read: FormulaReader): number | string | null {
  const text = stored.trim();
  return NUMBER.test(text) && Number.isFinite(Number(text)) ? Number(text) : read(text);
}

/** An inline list rule from the text between its quotes, or why it is not kept. A quote inside is refused: the
 *  Download writes no list holding one, so it would not come back; so is an empty item, which a list here cannot hold. */
function inlineListKind(body: string): Kind {
  if (body.length > EXCEL_LIST_CHARACTERS) return { reason: `its list is longer than Excel's ${EXCEL_LIST_CHARACTERS} characters` };
  if (body.includes('"')) return { reason: "an item of its list holds a quote" };
  const values = body.split(",").map(listItem);
  if (values.every((item) => item === "")) return { reason: "its list is empty" };
  return values.includes("") ? { reason: "an item of its list is empty" } : { fields: { type: "list", values } };
}

/** A list rule: its quoted values, or the range it reads. */
function listKind(formula1: string, read: FormulaReader): Kind {
  if (formula1 === CHECKBOX_LIST) return { fields: { type: "checkbox" } };
  if (formula1.startsWith('"') && formula1.endsWith('"') && formula1.length >= 2) return inlineListKind(formula1.slice(1, -1));
  const source = read(formula1);
  return source === null ? { reason: UNREADABLE_FORMULA } : { fields: { type: "list", source: source.slice(1) } };
}

/** A whole, decimal, date or text-length rule with its operator and bounds. */
function boundedKind(type: string, attributes: ReadonlyMap<string, string>, formulas: readonly string[], read: FormulaReader): Kind {
  const operator = OPERATORS[attributes.get("operator") ?? "between"];
  if (operator === undefined) return { reason: `its operator ${attributes.get("operator") ?? ""} is not one a rule here takes` };
  const pair = operator === "between" || operator === "notBetween";
  const bounds = formulas.slice(0, pair ? 2 : 1).map((formula) => boundOf(formula, read));
  if (bounds.length < (pair ? 2 : 1) || bounds.some((bound) => bound === null)) return { reason: UNREADABLE_FORMULA };
  const [value, value2] = bounds;
  return { fields: { type, operator, value, ...(pair ? { value2 } : {}) } };
}

/** The type-specific fields of a rule, or why it is not kept. */
function kindOf(attributes: ReadonlyMap<string, string>, formulas: readonly string[], read: FormulaReader): Kind {
  const type = attributes.get("type") ?? "none";
  const [formula1 = ""] = formulas;
  if (type === "list") return listKind(formula1.trim(), read);
  if (type === "custom") {
    const formula = read(formula1.trim());
    return formula === null ? { reason: UNREADABLE_FORMULA } : { fields: { type: "custom", formula } };
  }
  const bounded = BOUNDED[type];
  return bounded === undefined ? { reason: `a ${type} rule has no counterpart here` } : boundedKind(bounded, attributes, formulas, read);
}

// Excel's error alerts a rule here gives, as its `reject`: Stop refuses the entry, Warning asks; Information has none.
const REJECTS: Readonly<Record<string, boolean>> = { stop: true, warning: false };

const rejectOf = (attributes: ReadonlyMap<string, string>): boolean | undefined => REJECTS[(attributes.get("errorStyle") ?? "stop").trim()];

/** A rule's text shown only when `flag` is on; a flag left out is off, as the schema has it. */
const shownText = (attributes: ReadonlyMap<string, string>, text: string, flag: string): string | undefined => {
  const value = attributes.get(text);
  return value === undefined || value === "" || !isOn(attributes.get(flag)) ? undefined : value;
};

/** The messages and switches of a rule. With its error alert off, Excel takes any entry: the nearest a rule here comes
 *  is to ask rather than refuse. */
function extrasOf(attributes: ReadonlyMap<string, string>): Record<string, unknown> {
  const [prompt, error] = [shownText(attributes, "prompt", "showInputMessage"), shownText(attributes, "error", "showErrorMessage")];
  return {
    ...(prompt === undefined ? {} : { message: prompt }),
    ...(error === undefined ? {} : { error }),
    reject: isOn(attributes.get("showErrorMessage")) && rejectOf(attributes) === true,
    allowBlank: isOn(attributes.get("allowBlank")),
  };
}

/** `fields`' formulas as `range` reads them. */
function placed(fields: Record<string, unknown>, range: RuleRange): Record<string, unknown> {
  const moved = (value: unknown): unknown => (typeof value === "string" && value.startsWith("=") ? formulaFor(value, range) : value);
  const source = typeof fields["source"] === "string" ? { source: formulaFor(`=${fields["source"]}`, range).slice(1) } : {};
  return { range: range.range, ...fields, value: moved(fields["value"]), value2: moved(fields["value2"]), formula: moved(fields["formula"]), ...source };
}

/** `record` without the keys whose value is undefined. */
const defined = (record: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(Object.entries(record).filter(([, value]) => value !== undefined));

/** The content of `markup`'s first `name` element as written; "" without one. */
const childMarkup = (markup: string, name: string): string => elementsOf(markup, name)[0]?.content ?? "";

/** A formula element's text, entities decoded: Excel 2010's extension wraps it in `<xm:f>`. */
const formulaText = (markup: string): string => decodedXml(markup.includes("<") ? childMarkup(markup, "f") : markup);

/** One `<dataValidation>` as one rule per range, or why it is not kept. */
function rulesOf(tag: string, content: string, read: FormulaReader): { rules: Record<string, unknown>[] } | RuleNotKept {
  const attributes = attributesOf(tag);
  const sqref = attributes.get("sqref") ?? decodedXml(childMarkup(content, "sqref"));
  const ranges = ruleRanges(sqref);
  if (ranges.length === 0) return { range: sqref, reason: "its range is not one on this sheet" };
  if (rangesCut(sqref)) return { range: sqref, reason: "it covers more ranges than a rule here is read for" };
  const formulas = ["formula1", "formula2"].map((name) => formulaText(childMarkup(content, name)));
  const kind = kindOf(attributes, formulas, read);
  if ("reason" in kind) return { range: sqref, reason: kind.reason };
  if (rejectOf(attributes) === undefined) return { range: sqref, reason: "its error alert is neither Stop nor Warning, the two a rule here gives" };
  if (!originsAgree(sqref, (each) => each.map((range) => placed(kind.fields, range)))) return { range: sqref, reason: ORIGIN_UNSETTLED_REASON };
  const rules = ranges.map((range) => defined({ ...placed(kind.fields, range), ...extrasOf(attributes) }));
  const refusal = readerRefusal(rules, validationsRead);
  return refusal === null ? { rules } : { range: sqref, reason: refusal };
}

/** `rules` as the sheet's own reader reads them. */
function validationsRead(rules: readonly Record<string, unknown>[]): RulesRead {
  const read = readValidations(rules, EXCEL_ROWS);
  return { kept: read.validations.length, problems: read.problems };
}

/** A worksheet's data validation as a sheet's `validations`, at most `limit` rules, and each rule not kept with why;
 *  none, and `readLimit` told, when the sheet holds more `<dataValidation>`s than are read. */
export function worksheetValidations(
  sheetXml: string,
  read: FormulaReader,
  limit: number = MAX_XLSX_VALIDATIONS,
  meter: WorkMeter = unmetered,
  readLimit: number = MAX_XLSX_VALIDATIONS_READ,
): SheetValidations {
  const written = elementsOf(plainXmlMarkup(sheetXml, meter), "dataValidation", meter, readLimit + 1);
  if (written.length > readLimit) return { validations: [], notKept: [], readLimit };
  const found = written.map(({ attributes, content }) => rulesOf(attributes, content, read));
  const validations = found.flatMap((each) => ("rules" in each ? each.rules : []));
  const notKept = found.flatMap((each) => ("reason" in each ? [each] : []));
  const cut = validations.slice(limit).map((rule) => ({ range: String(rule["range"]), reason: `a sheet keeps at most ${limit} rules` }));
  return { validations: validations.slice(0, limit), notKept: [...notKept, ...cut] };
}
