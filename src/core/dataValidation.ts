// A sheet's data validation rules as written by a tool call, a saved file or a hand edit, read into the
// rules the card's editor applies, the reply checks and the Excel download writes. A rule that cannot be
// read is left out and named; the others still apply, and the workbook is never refused over one. Pure.

import { isRecord } from "agentcalc/internal/guards";
import { referenceBounds } from "agentcalc/internal/referenceArithmetic";
import { isAreaOnExcelGrid } from "agentcalc/internal/excelGrid";
import { readArea, type RuleArea } from "./conditionalFormat";
import { fail, isOneOf, type Read } from "./lenientRead";
import { cutJson } from "./cutText";

export const VALIDATION_TYPES = ["list", "checkbox", "wholeNumber", "decimal", "date", "textLength", "custom"] as const;
export const VALIDATION_OPERATORS = ["between", "notBetween", "=", "<>", ">", ">=", "<", "<="] as const;
export type ValidationOperator = (typeof VALIDATION_OPERATORS)[number];
const BOUNDED_TYPES = ["wholeNumber", "decimal", "date", "textLength"] as const;
type BoundedType = (typeof BOUNDED_TYPES)[number];

/** A bound: a number, or a formula (`=$B$1`, `=DATE(2025,1,1)`) read from the range's top-left cell. */
export type ValidationBound = number | string;
export type ListItem = string | number;

type ValidationKind =
  | { type: "list"; values: ListItem[] }
  | { type: "list"; source: string }
  | { type: "checkbox" }
  | { type: BoundedType; operator: ValidationOperator; value: ValidationBound; value2?: ValidationBound }
  | { type: "custom"; formula: string };

/** One rule, in the order written; no two read rules share a cell. */
export type DataValidation = ValidationKind & {
  /** Its place in the list as written, from 1: how the reply names it. */
  number: number;
  /** As written (`B2:B20`). */
  range: string;
  area: RuleArea;
  /** Shown in the editor when the cell is picked: Excel's input message. */
  message?: string;
  /** Shown when a value is refused: Excel's error alert. */
  error?: string;
  /** Refuse a value the rule does not allow (Excel's Stop), or let it in and flag it (Warning). */
  reject: boolean;
  /** A blank passes, as with Excel's "Ignore blank". */
  allowBlank: boolean;
};

export interface ReadValidations {
  validations: DataValidation[];
  problems: string[];
}

const isListItem = (raw: unknown): raw is ListItem => (typeof raw === "number" && Number.isFinite(raw)) || (typeof raw === "string" && raw !== "");

/** A bound as written: a finite number, or a formula starting with `=`. */
const readBound = (raw: unknown): ValidationBound | null =>
  (typeof raw === "number" && Number.isFinite(raw)) || (typeof raw === "string" && /^=\s*\S/.test(raw)) ? raw : null;

/** A list's source: a range, perhaps on another sheet, written with or without `=`; kept without it. */
export function readSource(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const text = raw.trim().replace(/^=/, "").trim();
  const bounds = referenceBounds(text);
  return bounds !== null && isAreaOnExcelGrid(bounds) ? text : null;
}

function readList(raw: Record<string, unknown>): Read<ValidationKind> {
  const [values, source] = [raw["values"], raw["source"]];
  if ((values === undefined) === (source === undefined)) return fail("a list takes values or source, not both or neither");
  if (source !== undefined) {
    const read = readSource(source);
    return read === null ? fail(`source ${cutJson(source)} is not a range such as =$F$2:$F$5`) : { value: { type: "list", source: read } };
  }
  if (!Array.isArray(values) || values.length === 0 || !Array.from(values, (item: unknown) => item).every(isListItem))
    return fail(`values ${cutJson(values)} is not a list of texts and numbers`);
  return { value: { type: "list", values: Array.from(values, (item: unknown) => item).filter(isListItem) } };
}

/** A key's value, or `fallback` when the key is not written; a written null is read, and refused, like any wrong value. */
const writtenOr = (raw: Record<string, unknown>, key: string, fallback: unknown): unknown => (raw[key] === undefined ? fallback : raw[key]);

function readBounded(raw: Record<string, unknown>, type: BoundedType): Read<ValidationKind> {
  const operator = writtenOr(raw, "operator", "between");
  if (!isOneOf(VALIDATION_OPERATORS, operator)) return fail(`operator ${cutJson(operator)} is not one of ${VALIDATION_OPERATORS.join(", ")}`);
  const value = readBound(raw["value"]);
  if (value === null) return fail(`value ${cutJson(raw["value"])} is no number or formula`);
  if (operator !== "between" && operator !== "notBetween") return { value: { type, operator, value } };
  const value2 = readBound(raw["value2"]);
  return value2 === null ? fail(`${operator} needs a value2 that is a number or formula`) : { value: { type, operator, value, value2 } };
}

function readKind(raw: Record<string, unknown>): Read<ValidationKind> {
  const type = raw["type"];
  if (type === "list") return readList(raw);
  if (type === "checkbox") return { value: { type } };
  if (isOneOf(BOUNDED_TYPES, type)) return readBounded(raw, type);
  if (type !== "custom") return fail(`type ${cutJson(type)} is not one of ${VALIDATION_TYPES.join(", ")}`);
  const formula = raw["formula"];
  if (typeof formula !== "string" || formula.replace(/^=/, "").trim() === "") return fail(`formula ${cutJson(formula)} is not a formula`);
  return { value: { type, formula: formula.startsWith("=") ? formula : `=${formula}` } };
}

/** The optional texts and switches of a rule, or why one cannot be read. */
function readExtras(raw: Record<string, unknown>): Read<Pick<DataValidation, "message" | "error" | "reject" | "allowBlank">> {
  const [message, error, reject, allowBlank] = [raw["message"], raw["error"], writtenOr(raw, "reject", true), writtenOr(raw, "allowBlank", true)];
  if (message !== undefined && typeof message !== "string") return fail(`message ${cutJson(message)} is not text`);
  if (error !== undefined && typeof error !== "string") return fail(`error ${cutJson(error)} is not text`);
  if (typeof reject !== "boolean") return fail(`reject ${cutJson(reject)} is not true or false`);
  if (typeof allowBlank !== "boolean") return fail(`allowBlank ${cutJson(allowBlank)} is not true or false`);
  return { value: { ...(message === undefined ? {} : { message }), ...(error === undefined ? {} : { error }), reject, allowBlank } };
}

/** One rule, or why it cannot be read. */
function readRule(raw: unknown, index: number, sheetRows: number): Read<DataValidation> {
  if (!isRecord(raw)) return fail("is not an object such as {range, type}");
  const range = raw["range"];
  const area = readArea(range, sheetRows);
  if (typeof range !== "string" || area === null) return fail(`range ${cutJson(range)} is not a range on this sheet such as B2:B20`);
  const kind = readKind(raw);
  if ("problem" in kind) return kind;
  const extras = readExtras(raw);
  return "problem" in extras ? extras : { value: { ...kind.value, ...extras.value, number: index + 1, range, area } };
}

const overlaps = (a: RuleArea, b: RuleArea): boolean => a.top <= b.bottom && b.top <= a.bottom && a.left <= b.right && b.left <= a.right;

/** `read` with a rule overlapping an earlier kept one turned into a problem: Excel keeps one rule per cell. */
function withoutOverlaps(read: readonly Read<DataValidation>[]): Read<DataValidation>[] {
  const kept: DataValidation[] = [];
  return read.map((entry) => {
    if ("problem" in entry) return entry;
    const earlier = kept.find((rule) => overlaps(rule.area, entry.value.area));
    if (earlier) return fail(`range ${entry.value.range} overlaps rule ${earlier.number}'s; a cell takes one rule, as in Excel`);
    kept.push(entry.value);
    return entry;
  });
}

/** Each readable rule in the order written, and a line for each rule left out. A whole column (`B:B`) reaches row `sheetRows`. */
export function readValidations(raw: unknown, sheetRows: number): ReadValidations {
  if (raw === undefined) return { validations: [], problems: [] };
  if (!Array.isArray(raw)) return { validations: [], problems: [`validations must be a list, not ${cutJson(raw)}`] };
  const read = withoutOverlaps(Array.from(raw, (entry: unknown, index) => readRule(entry, index, sheetRows)));
  return {
    validations: read.flatMap((rule) => ("value" in rule ? [rule.value] : [])),
    problems: read.flatMap((rule, index) => ("problem" in rule ? [`rule ${index + 1}: ${rule.problem}`] : [])),
  };
}

const covers = (area: RuleArea, row: number, col: number): boolean => row >= area.top && row <= area.bottom && col >= area.left && col <= area.right;

/** The rule that applies at `row`, `col`; rules do not overlap once read. */
export const validationAt = (validations: readonly DataValidation[], row: number, col: number): DataValidation | undefined =>
  validations.find((rule) => covers(rule.area, row, col));
