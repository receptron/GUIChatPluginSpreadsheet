// One `<cfRule>` of an opened worksheet as the type and fields of a sheet's conditional format: Excel's rule
// types turned back into this workbook's (`cellIs` is `cellValue`, `top10` is `top` or `bottom`), and the text
// rules Excel stores with a formula (`beginsWith`, `containsBlanks`, `timePeriod`…) kept as that formula. Pure.

import { attributesOf, isOn } from "./xlsxDataTableImport";
import { elementsOf } from "./xmlElements";
import type { FormulaReader } from "./xlsxValidationImport";
import { rgbOf } from "./xlsxDxfImport";
import { DEFAULT_BAR_COLOUR } from "./conditionalFormat";

export type RuleParts = { fields: Record<string, unknown>; drawsItself: boolean } | { reason: string };

const COMPARISONS: Readonly<Record<string, string>> = {
  greaterThan: ">",
  greaterThanOrEqual: ">=",
  lessThan: "<",
  lessThanOrEqual: "<=",
  equal: "=",
  notEqual: "<>",
  between: "between",
  notBetween: "notBetween",
};
const THRESHOLDS: Readonly<Record<string, string>> = { min: "min", max: "max", num: "number", percent: "percent", percentile: "percentile" };
const PLAIN: Readonly<Record<string, string>> = { duplicateValues: "duplicate", uniqueValues: "unique" };
// Text and time rules Excel stores with the formula it tests; kept as that formula.
const FORMULA_RULES = new Set([
  "beginsWith",
  "endsWith",
  "notContainsText",
  "containsBlanks",
  "notContainsBlanks",
  "containsErrors",
  "notContainsErrors",
  "timePeriod",
]);
const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;
const QUOTED = /^"((?:[^"]|"")*)"$/;
const UNREADABLE_FORMULA = "its formula cannot be read here";

const highlight = (fields: Record<string, unknown>): RuleParts => ({ fields, drawsItself: false });
const drawing = (fields: Record<string, unknown>): RuleParts => ({ fields, drawsItself: true });

/** A cell-value rule's value: a number, a text, or a formula. */
function valueOf(stored: string, read: FormulaReader): number | string | null {
  if (NUMBER.test(stored)) return Number(stored);
  const text = QUOTED.exec(stored)?.[1];
  return text === undefined ? read(stored) : text.replaceAll('""', '"');
}

/** Whether a stored value is a quoted text starting with `=`, which a rule's value here reads as a formula. */
const isFormulaLikeText = (stored: string): boolean => QUOTED.exec(stored)?.[1]?.startsWith("=") === true;

function cellIsParts(attributes: ReadonlyMap<string, string>, formulas: readonly string[], read: FormulaReader): RuleParts {
  const operator = COMPARISONS[attributes.get("operator") ?? ""];
  if (operator === undefined) return { reason: `its operator ${attributes.get("operator") ?? "(none)"} is not one a rule here takes` };
  const pair = operator === "between" || operator === "notBetween";
  const stored = formulas.slice(0, pair ? 2 : 1);
  if (stored.some(isFormulaLikeText)) return { reason: "its value is a text starting with =, which a rule here reads as a formula" };
  const values = stored.map((formula) => valueOf(formula, read));
  if (values.length < (pair ? 2 : 1) || values.some((value) => value === null)) return { reason: UNREADABLE_FORMULA };
  return highlight({ type: "cellValue", operator, value: values[0], ...(pair ? { value2: values[1] } : {}) });
}

/** A rule kept as the formula it tests. */
function formulaParts(formulas: readonly string[], read: FormulaReader): RuleParts {
  const [stored] = formulas;
  const formula = stored === undefined || stored === "" ? null : read(stored);
  return formula === null ? { reason: UNREADABLE_FORMULA } : highlight({ type: "formula", formula });
}

/** A text rule as text when it tests containing its text; another operator (notContains, beginsWith…) or a rule with no
 *  text is read through the formula Excel stored, which is what Excel tests. */
function containsTextParts(attributes: ReadonlyMap<string, string>, formulas: readonly string[], read: FormulaReader): RuleParts {
  const operator = attributes.get("operator")?.trim() ?? "containsText";
  const text = attributes.get("text");
  return operator === "containsText" && text !== undefined ? highlight({ type: "containsText", text }) : formulaParts(formulas, read);
}

function rankParts(attributes: ReadonlyMap<string, string>): RuleParts {
  const rank = Number(attributes.get("rank") ?? "10");
  return highlight({ type: isOn(attributes.get("bottom")) ? "bottom" : "top", rank, percent: isOn(attributes.get("percent")) });
}

function averageParts(attributes: ReadonlyMap<string, string>): RuleParts {
  if (attributes.has("stdDev") || isOn(attributes.get("equalAverage"))) return { reason: "stdDev and equalAverage have no counterpart here" };
  const below = attributes.has("aboveAverage") && !isOn(attributes.get("aboveAverage"));
  return highlight({ type: below ? "belowAverage" : "aboveAverage" });
}

/** A `<cfvo>` as a threshold (`gte` kept for an icon set), or null for a formula or a type a rule here lacks. */
function thresholdOf(tag: string, withGte: boolean): Record<string, unknown> | null {
  const attributes = attributesOf(tag);
  const type = THRESHOLDS[attributes.get("type") ?? ""];
  if (type === undefined) return null;
  if (type === "min" || type === "max") return { type };
  const value = Number(attributes.get("val"));
  if (!NUMBER.test(attributes.get("val")?.trim() ?? "") || !Number.isFinite(value)) return null;
  return withGte && attributes.has("gte") && !isOn(attributes.get("gte")) ? { type, value, gte: false } : { type, value };
}

/** The thresholds and colours of a scale, bar or icon set's body. */
function bodyOf(
  content: string,
  tag: string,
  withGte = false,
): { stops: (Record<string, unknown> | null)[]; colors: (string | null)[]; attributes: Map<string, string> } {
  const [body] = elementsOf(content, tag);
  const inner = body?.content ?? "";
  const colors = elementsOf(inner, "color").map(({ attributes }) => rgbOf(attributesOf(attributes)) ?? null);
  return {
    stops: elementsOf(inner, "cfvo").map(({ attributes }) => thresholdOf(attributes, withGte)),
    colors,
    attributes: attributesOf(body?.attributes ?? ""),
  };
}

const THEME_OR_FORMULA = "a threshold is a formula or a colour is not RGB";

function scaleParts(content: string): RuleParts {
  const { stops, colors } = bodyOf(content, "colorScale");
  if (stops.some((stop) => stop === null) || colors.some((colour) => colour === null)) return { reason: THEME_OR_FORMULA };
  return drawing({ type: "colorScale", colors, stops });
}

// The data bar attributes a bar here draws as written, each at Excel's default; any other changes the bar.
const DEFAULT_BAR: Readonly<Record<string, (value: string) => boolean>> = {
  minLength: (value) => value.trim() === "10",
  maxLength: (value) => value.trim() === "90",
  showValue: (value) => isOn(value),
  gradient: (value) => isOn(value),
};

/** Whether every attribute is one `drawn` takes, with a value it draws as written. */
const attributesDrawn = (attributes: ReadonlyMap<string, string>, drawn: Readonly<Record<string, (value: string) => boolean>>): boolean =>
  [...attributes].every(([name, value]) => drawn[name]?.(value) === true);

function barParts(content: string): RuleParts {
  const { stops, colors, attributes } = bodyOf(content, "dataBar");
  if (!attributesDrawn(attributes, DEFAULT_BAR)) return { reason: "its bar sets a length, hides the value or is drawn otherwise than a bar here draws" };
  if (stops.length !== 2 || colors.length > 1) return { reason: "its bar has other than two thresholds or more than one colour" };
  const [min, max] = stops;
  const [color] = colors;
  if (min === null || max === null || min === undefined || max === undefined || color === null) return { reason: THEME_OR_FORMULA };
  return drawing({ type: "dataBar", min, max, color: color ?? DEFAULT_BAR_COLOUR });
}

// The `<iconSet>` attributes an icon set here draws as written: `percent` only as its default, on.
const DRAWN_ICONS: Readonly<Record<string, (value: string) => boolean>> = {
  iconSet: () => true,
  reverse: () => true,
  showValue: () => true,
  percent: (value) => isOn(value),
};

function iconParts(content: string): RuleParts {
  const { stops, attributes } = bodyOf(content, "iconSet", true);
  if (!attributesDrawn(attributes, DRAWN_ICONS)) {
    return { reason: "its icons are custom, or its thresholds are read otherwise than as percents of the range" };
  }
  if (stops.some((stop) => stop === null)) return { reason: THEME_OR_FORMULA };
  const flags = {
    ...(isOn(attributes.get("reverse")) ? { reverse: true } : {}),
    ...(attributes.has("showValue") && !isOn(attributes.get("showValue")) ? { showValue: false } : {}),
  };
  return drawing({ type: "iconSet", icons: attributes.get("iconSet") ?? "3TrafficLights1", stops: stops.slice(1), ...flags });
}

/** The type and fields of one rule, or why it is not kept. */
export function cfRuleKind(attributes: ReadonlyMap<string, string>, content: string, formulas: readonly string[], read: FormulaReader): RuleParts {
  const type = attributes.get("type") ?? "";
  if (type === "cellIs") return cellIsParts(attributes, formulas, read);
  if (type === "expression" || FORMULA_RULES.has(type)) return formulaParts(formulas, read);
  if (type === "containsText") return containsTextParts(attributes, formulas, read);
  if (type === "top10") return rankParts(attributes);
  if (type === "aboveAverage") return averageParts(attributes);
  const plain = PLAIN[type];
  if (plain !== undefined) return highlight({ type: plain });
  if (type === "colorScale") return scaleParts(content);
  if (type === "dataBar") return barParts(content);
  return type === "iconSet" ? iconParts(content) : { reason: `a ${type || "typeless"} rule has no counterpart here` };
}
