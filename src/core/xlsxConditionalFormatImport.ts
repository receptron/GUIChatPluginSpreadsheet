// An opened worksheet's conditional formats: each `<cfRule>` of its markup, in priority order, as the sheet's
// `conditionalFormats` (conditionalFormat.ts reads them), with the look of its differential format; one rule per
// range of its sqref. A rule this workbook cannot hold is named with why. Pure: the markup in.

import { attributesOf, decodedXml, isOn } from "./xlsxDataTableImport";
import { elementsOf, xmlElements } from "./xmlElements";
import { plainXmlMarkup } from "./xmlLexical";
import { formulaFor, ORIGIN_UNSETTLED_REASON, originsAgree, rangesCut, ruleRanges } from "./xlsxRuleRanges";
import { cfRuleKind, type RuleParts } from "./xlsxCfRuleKinds";
import type { DxfLook, HighlightSpec } from "./xlsxDxfImport";
import type { FormulaReader, RuleNotKept } from "./xlsxValidationImport";
import { unmetered, type WorkMeter } from "../engine/workMeter";
import { readConditionalFormats } from "./conditionalFormat";
import { readerRefusal, type RulesRead } from "./xlsxRuleCheck";
import { EXCEL_ROWS } from "./sheetLayout";

/** The most conditional formats a sheet takes from a file; the rest are named in the reply. */
const MAX_XLSX_CONDITIONAL_FORMATS = 1_000;

export interface SheetConditionalFormats {
  conditionalFormats: Record<string, unknown>[];
  notKept: RuleNotKept[];
}

interface WrittenRule {
  sqref: string;
  priority: number;
  attributes: Map<string, string>;
  content: string;
}

// The extension Excel 2010 added holds its own copy of a data bar's extras, and rules only it can hold.
const EXTENSION_LIST = String.raw`(?:[^\s<>/:"'=!?]+:)?extLst`;

/** `markup` with its extension lists cut out, so each rule there is not read as one of the sheet's own. */
function withoutExtensions(markup: string, meter: WorkMeter): string {
  const lists = xmlElements(markup, EXTENSION_LIST, meter);
  const starts = [0, ...lists.map(({ end }) => end)];
  const ends = [...lists.map(({ start }) => start), markup.length];
  return starts.map((from, index) => markup.slice(from, ends[index])).join("");
}

/** Each `<cfRule>` of the sheet's own formatting, with its sqref, in priority order (ties as written). */
function writtenRules(markup: string, meter: WorkMeter): WrittenRule[] {
  const rules = elementsOf(markup, "conditionalFormatting", meter).flatMap(({ attributes, content }) => {
    const sqref = attributesOf(attributes).get("sqref") ?? "";
    return elementsOf(content, "cfRule", meter).map((rule) => {
      const ruleAttributes = attributesOf(rule.attributes);
      const priority = Number(ruleAttributes.get("priority"));
      return { sqref, priority: Number.isFinite(priority) ? priority : Number.MAX_SAFE_INTEGER, attributes: ruleAttributes, content: rule.content };
    });
  });
  return rules.toSorted((a, b) => a.priority - b.priority);
}

/** A formula's stored text in `content`, entities decoded: each `<formula>` in order. */
const formulasIn = (content: string): string[] => elementsOf(content, "formula").map((formula) => decodedXml(formula.content).trim());

/** The look of a highlight rule: its dxf's, when that draws something that reads; else why it is not kept. */
function lookOf(parts: Extract<RuleParts, { fields: unknown }>, attributes: ReadonlyMap<string, string>, dxfs: readonly DxfLook[]): HighlightSpec | string {
  if (parts.drawsItself) return {};
  const look = dxfs[Number(attributes.get("dxfId") ?? "-1")];
  if (look === null) return "its look has a part a rule here does not draw";
  return look === undefined || Object.keys(look).length === 0 ? "its look has no RGB fill, colour, bold or italic" : look;
}

/** The formula fields of `fields` as `range` reads them. */
function placedFields(fields: Record<string, unknown>, range: Parameters<typeof formulaFor>[1]): Record<string, unknown> {
  const moved = (value: unknown): unknown => (typeof value === "string" && value.startsWith("=") ? formulaFor(value, range) : value);
  const formulaKeys = ["value", "value2", "formula"].filter((key) => fields[key] !== undefined);
  return { ...fields, ...Object.fromEntries(formulaKeys.map((key) => [key, moved(fields[key])])) };
}

/** One written rule as one format per range, or why it is not kept. */
function formatsOf(rule: WrittenRule, read: FormulaReader, dxfs: readonly DxfLook[]): { formats: Record<string, unknown>[] } | RuleNotKept {
  const ranges = ruleRanges(rule.sqref);
  if (ranges.length === 0) return { range: rule.sqref, reason: "its range is not one on this sheet" };
  if (rangesCut(rule.sqref)) return { range: rule.sqref, reason: "it covers more ranges than a rule here is read for" };
  const parts = cfRuleKind(rule.attributes, rule.content, formulasIn(rule.content), read);
  if ("reason" in parts) return { range: rule.sqref, reason: parts.reason };
  const style = lookOf(parts, rule.attributes, dxfs);
  if (typeof style === "string") return { range: rule.sqref, reason: style };
  if (!originsAgree(rule.sqref, (each) => each.map((range) => placedFields(parts.fields, range))))
    return { range: rule.sqref, reason: ORIGIN_UNSETTLED_REASON };
  const shared = { ...(parts.drawsItself ? {} : { style }), ...(isOn(rule.attributes.get("stopIfTrue")) ? { stopIfTrue: true } : {}) };
  const formats = ranges.map((range) => Object.assign({ range: range.range }, placedFields(parts.fields, range), shared));
  const refusal = readerRefusal(formats, formatsRead);
  return refusal === null ? { formats } : { range: rule.sqref, reason: refusal };
}

/** `formats` as the sheet's own reader reads them. */
function formatsRead(formats: readonly Record<string, unknown>[]): RulesRead {
  const read = readConditionalFormats(formats, EXCEL_ROWS);
  return { kept: read.formats.length, problems: read.problems };
}

/** A worksheet's conditional formats as a sheet's `conditionalFormats`, at most `limit`, and each rule not kept with why. */
export function worksheetConditionalFormats(
  sheetXml: string,
  read: FormulaReader,
  dxfs: readonly DxfLook[],
  limit: number = MAX_XLSX_CONDITIONAL_FORMATS,
  meter: WorkMeter = unmetered,
): SheetConditionalFormats {
  const markup = withoutExtensions(plainXmlMarkup(sheetXml, meter), meter);
  const found = writtenRules(markup, meter).map((rule) => formatsOf(rule, read, dxfs));
  const formats = found.flatMap((each) => ("formats" in each ? each.formats : []));
  const notKept = found.flatMap((each) => ("reason" in each ? [each] : []));
  const cut = formats.slice(limit).map((format) => ({ range: String(format["range"]), reason: `a sheet keeps at most ${limit} conditional formats` }));
  return { conditionalFormats: formats.slice(0, limit), notKept: [...notKept, ...cut] };
}
