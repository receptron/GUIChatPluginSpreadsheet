/**
 * Conditional formats written into an .xlsx package SheetJS made, which writes none: each highlight
 * rule's look becomes a differential format (`<dxf>`) in `styles.xml`, and each rule a `<cfRule>` in its
 * sheet, in priority order, with Excel's own rule types. A rule whose formula Excel could not read
 * (xlsxFormula.ts) is left out of the file; the card still draws it. Pure: XML text in, XML text out.
 */

import type { ConditionalFormat, RuleStyle, RuleValue, Threshold } from "../core/conditionalFormat";
import { ruleFormulaOf } from "../core/ruleFormula";
import { colourHex, type StyleColour } from "../core/styleColour";
import { indexToColumn } from "agentcalc/internal/parser";
import { excelStoredFormula } from "./xlsxFormula";

const OPERATORS: Readonly<Record<string, string>> = {
  ">": "greaterThan",
  ">=": "greaterThanOrEqual",
  "<": "lessThan",
  "<=": "lessThanOrEqual",
  "=": "equal",
  "<>": "notEqual",
  between: "between",
  notBetween: "notBetween",
};
const THRESHOLD_TYPES: Readonly<Record<Threshold["type"], string>> = { min: "min", max: "max", number: "num", percent: "percent", percentile: "percentile" };
// Where a sheet's conditional formatting goes: before the first of these that SheetJS wrote (CT_Worksheet's order).
const AFTER_FORMATTING =
  /<(?:dataValidations|hyperlinks|printOptions|pageMargins|pageSetup|headerFooter|rowBreaks|colBreaks|customProperties|cellWatches|ignoredErrors|smartTags|drawing|legacyDrawing|legacyDrawingHF|picture|oleObjects|controls|webPublishItems|tableParts|extLst)\b|<\/worksheet>/;

const escaped = (text: string): string => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
const argb = (colour: StyleColour): string => `FF${colourHex(colour).slice(1).toUpperCase()}`;
const formulaXml = (formula: string): string => `<formula>${escaped(formula)}</formula>`;

/** Bold or italic set on (`<b/>`), taken off (`<b val="0"/>`), or left as the cell has it. */
const emphasisXml = (tag: "b" | "i", on: boolean | undefined): string => (on === undefined ? "" : on ? `<${tag}/>` : `<${tag} val="0"/>`);

/** A highlight rule's look as a differential format, its fill written as Excel writes one: the colour in bgColor, no pattern type. */
export function dxfXml(style: RuleStyle): string {
  const font = [emphasisXml("b", style.bold), emphasisXml("i", style.italic), style.color ? `<color rgb="${argb(style.color)}"/>` : ""].join("");
  const fill = style.fill ? `<fill><patternFill><bgColor rgb="${argb(style.fill)}"/></patternFill></fill>` : "";
  return `<dxf>${font === "" ? "" : `<font>${font}</font>`}${fill}</dxf>`;
}

/** A rule value as a cfRule's formula: a number, quoted text, or a formula; null when Excel could not read it. */
function valueFormula(value: RuleValue): string | null {
  if (typeof value === "number") return String(value);
  return value.startsWith("=") ? excelStoredFormula(value) : `"${value.replaceAll('"', '""')}"`;
}

const cfvoXml = (threshold: Threshold): string =>
  `<cfvo type="${THRESHOLD_TYPES[threshold.type]}"${threshold.value === undefined ? "" : ` val="${threshold.value}"`}/>`;

type RuleParts = { attributes: string; body: string } | null;

const PLAIN_RULES: Readonly<Record<string, string>> = {
  aboveAverage: 'type="aboveAverage"',
  belowAverage: 'type="aboveAverage" aboveAverage="0"',
  duplicate: 'type="duplicateValues"',
  unique: 'type="uniqueValues"',
};

function cellValueParts(format: Extract<ConditionalFormat, { type: "cellValue" }>): RuleParts {
  const values = [format.value, ...(format.value2 === undefined ? [] : [format.value2])].map(valueFormula);
  if (!values.every((value): value is string => value !== null)) return null;
  return { attributes: `type="cellIs" operator="${OPERATORS[format.operator] ?? "equal"}"`, body: values.map(formulaXml).join("") };
}

const rankParts = (format: Extract<ConditionalFormat, { type: "top" | "bottom" }>): RuleParts => ({
  attributes: `type="top10" rank="${format.rank}"${format.percent ? ' percent="1"' : ""}${format.type === "bottom" ? ' bottom="1"' : ""}`,
  body: "",
});

/** A formula or text rule, its formula written for the range's top-left cell `topLeft`. */
function formulaParts(format: ConditionalFormat, topLeft: string): RuleParts {
  const formula = ruleFormulaOf(format, topLeft);
  const stored = formula === null ? null : excelStoredFormula(formula);
  if (stored === null) return null;
  const attributes = format.type === "containsText" ? `type="containsText" operator="containsText" text="${escaped(format.text)}"` : 'type="expression"';
  return { attributes, body: formulaXml(stored) };
}

/** The attributes and body of a highlight rule's cfRule; null when it cannot be written. */
function highlightParts(format: ConditionalFormat, topLeft: string): RuleParts {
  if (format.type === "cellValue") return cellValueParts(format);
  if (format.type === "top" || format.type === "bottom") return rankParts(format);
  const plain = PLAIN_RULES[format.type];
  return plain === undefined ? formulaParts(format, topLeft) : { attributes: plain, body: "" };
}

/** A colour scale's or data bar's body. */
function drawingBody(format: ConditionalFormat): string | null {
  if (format.type === "colorScale") {
    return `<colorScale>${format.stops.map(cfvoXml).join("")}${format.colors.map((colour) => `<color rgb="${argb(colour)}"/>`).join("")}</colorScale>`;
  }
  if (format.type === "dataBar") return `<dataBar>${cfvoXml(format.min)}${cfvoXml(format.max)}<color rgb="${argb(format.color)}"/></dataBar>`;
  return format.type === "iconSet" ? iconSetXml(format) : null;
}

/** An icon set: its name, the lowest band's floor (0 percent, as Excel writes it), then each threshold, gte="0" where it is strict. */
function iconSetXml(format: Extract<ConditionalFormat, { type: "iconSet" }>): string {
  const flags = `${format.reverse ? ' reverse="1"' : ""}${format.showValue ? "" : ' showValue="0"'}`;
  const thresholds = format.stops.map((stop) => cfvoXml(stop).replace("/>", stop.gte ? "/>" : ' gte="0"/>'));
  return `<iconSet iconSet="${format.icons}"${flags}><cfvo type="percent" val="0"/>${thresholds.join("")}</iconSet>`;
}

const sqrefOf = ({ area }: ConditionalFormat): string => {
  const start = `${indexToColumn(area.left)}${area.top + 1}`;
  const end = `${indexToColumn(area.right)}${area.bottom + 1}`;
  return start === end ? start : `${start}:${end}`;
};

/** One rule's `<conditionalFormatting>`, its look added to `dxfs`; null when it cannot be written. */
function formattingXml(format: ConditionalFormat, priority: number, dxfs: string[]): string | null {
  const stop = format.stopIfTrue ? ' stopIfTrue="1"' : "";
  const drawing = drawingBody(format);
  const sqref = sqrefOf(format);
  if (drawing !== null)
    return `<conditionalFormatting sqref="${sqref}"><cfRule type="${format.type}" priority="${priority}"${stop}>${drawing}</cfRule></conditionalFormatting>`;
  const parts = highlightParts(format, sqref.split(":")[0] ?? sqref);
  if (parts === null) return null;
  const dxf = dxfXml(format.style);
  const known = dxfs.indexOf(dxf);
  const dxfId = known === -1 ? dxfs.push(dxf) - 1 : known;
  return `<conditionalFormatting sqref="${sqref}"><cfRule ${parts.attributes} dxfId="${dxfId}" priority="${priority}"${stop}>${parts.body}</cfRule></conditionalFormatting>`;
}

/** `sheetXml` with `formats` written in priority order. */
function patchSheet(sheetXml: string, formats: readonly ConditionalFormat[], dxfs: string[], firstPriority: number): { xml: string; written: number } {
  const written = formats.flatMap((format, index) => {
    const xml = formattingXml(format, firstPriority + index, dxfs);
    return xml === null ? [] : [xml];
  });
  const at = AFTER_FORMATTING.exec(sheetXml)?.index ?? sheetXml.length;
  return { xml: written.length === 0 ? sheetXml : `${sheetXml.slice(0, at)}${written.join("")}${sheetXml.slice(at)}`, written: formats.length };
}

/** `stylesXml` with `dxfs` as its differential formats. */
function withDxfs(stylesXml: string, dxfs: readonly string[]): string {
  if (dxfs.length === 0) return stylesXml;
  const element = /<dxfs\b[^>]*?(?:\/>|>[\s\S]*?<\/dxfs>)/.exec(stylesXml)?.[0];
  const list = `<dxfs count="${dxfs.length}">${dxfs.join("")}</dxfs>`;
  if (element !== undefined) return stylesXml.replace(element, () => list);
  return stylesXml.replace(/<tableStyles\b|<\/styleSheet>/, (next) => `${list}${next}`);
}

/** The package's `styles.xml` and sheet XMLs with every sheet's conditional formats written. */
export function withConditionalFormatsXml(
  stylesXml: string,
  sheetXmls: readonly string[],
  sheetFormats: readonly (readonly ConditionalFormat[])[],
): { stylesXml: string; sheetXmls: string[] } {
  const dxfs: string[] = [];
  const priority = { next: 1 };
  const sheets = sheetXmls.map((xml, index) => {
    const patched = patchSheet(xml, sheetFormats[index] ?? [], dxfs, priority.next);
    priority.next += patched.written;
    return patched.xml;
  });
  return { stylesXml: withDxfs(stylesXml, dxfs), sheetXmls: sheets };
}
