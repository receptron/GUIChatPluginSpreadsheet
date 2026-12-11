// The differential formats of an opened workbook's styles.xml (`<dxfs>`), which its conditional formats draw
// with, as the highlight a rule here draws: fill, font colour, bold and italic. Only RGB colours read; a theme
// or indexed colour is left out of the look. Pure: the styles part's text in.

import { attributesOf, isOn } from "./xlsxDataTableImport";
import { elementsOf } from "./xmlElements";
import { plainXmlMarkup } from "./xmlLexical";
import { unmetered, type WorkMeter } from "./workMeter";

/** The most differential formats read; a rule naming one past them draws nothing that reads. */
const MAX_XLSX_DXFS = 4_096;

/** The highlight a rule draws, as a sheet's `conditionalFormats` writes its `style`. */
export interface HighlightSpec {
  fill?: string;
  color?: string;
  bold?: boolean;
  italic?: boolean;
}

const ARGB = /^(?:[0-9a-f]{2})?([0-9a-f]{6})$/i;

/** The first `name` element's attributes in `markup`, if any. */
const firstTag = (markup: string, name: string): Map<string, string> | undefined => {
  const [found] = elementsOf(markup, name);
  return found === undefined ? undefined : attributesOf(found.attributes);
};

/** A `<color>`'s RGB as `#rrggbb`; undefined for a theme, indexed or automatic colour. */
export const rgbOf = (attributes: ReadonlyMap<string, string> | undefined): string | undefined => {
  const hex = ARGB.exec(attributes?.get("rgb")?.trim() ?? "")?.[1];
  return hex === undefined ? undefined : `#${hex.toLowerCase()}`;
};

/** Bold or italic as the font sets it: on, off (`val="0"`), or not set. */
const emphasisOf = (font: string, tag: "b" | "i" | "strike"): boolean | undefined => {
  const attributes = firstTag(font, tag);
  return attributes === undefined ? undefined : !attributes.has("val") || isOn(attributes.get("val"));
};

/** A dxf as a rule here draws it, or null when it draws what a rule here cannot: a pattern or gradient fill, a
 *  border, a number format, an underline or a strikethrough. */
export type DxfLook = HighlightSpec | null;

// The pattern types a highlight draws as one colour: Excel's own highlight writes none, a solid one names it.
const ONE_COLOUR_PATTERNS: ReadonlySet<string> = new Set(["", "solid"]);

/** A dxf's fill colour: a solid pattern draws its fgColor when it has one; Excel writes a highlight with no pattern
 *  type, drawn in bgColor. A theme or indexed colour there reads as none; null for a pattern or gradient. */
function fillOf(fill: string): string | undefined | null {
  const pattern = firstTag(fill, "patternFill")?.get("patternType")?.trim() ?? "";
  if (pattern === "none") return undefined;
  if (!ONE_COLOUR_PATTERNS.has(pattern) || elementsOf(fill, "gradientFill").length > 0) return null;
  const foreground = firstTag(fill, "fgColor");
  return rgbOf(pattern === "solid" && foreground !== undefined ? foreground : firstTag(fill, "bgColor"));
}

const BORDER_SIDES = ["left", "right", "top", "bottom", "diagonal", "start", "end", "vertical", "horizontal"];
const NO_LINE: ReadonlySet<string> = new Set(["", "none"]);

/** Whether a `<border>`'s content draws a line: a side with a style other than none. */
const drawsBorder = (border: string): boolean =>
  BORDER_SIDES.some((side) => elementsOf(border, side).some(({ attributes }) => !NO_LINE.has(attributesOf(attributes).get("style")?.trim() ?? "")));

/** Whether the font underlines or strikes through: an underline of any style but none, a strikethrough on. */
const marksText = (font: string): boolean => {
  const underline = firstTag(font, "u");
  return (underline !== undefined && underline.get("val")?.trim() !== "none") || emphasisOf(font, "strike") === true;
};

/** Whether the dxf changes what a highlight here leaves alone: a border, a number format, underline or strikethrough. */
const drawsMore = (dxf: string, font: string): boolean =>
  drawsBorder(elementsOf(dxf, "border")[0]?.content ?? "") || elementsOf(dxf, "numFmt").length > 0 || marksText(font);

/** One `<dxf>`'s content as a highlight (empty when it sets nothing that reads), or null for one it cannot draw. */
function highlightOf(dxf: string): DxfLook {
  const font = elementsOf(dxf, "font")[0]?.content ?? "";
  const fill = fillOf(elementsOf(dxf, "fill")[0]?.content ?? "");
  if (fill === null || drawsMore(dxf, font)) return null;
  const look: HighlightSpec = { fill, color: rgbOf(firstTag(font, "color")), bold: emphasisOf(font, "b"), italic: emphasisOf(font, "i") };
  return Object.fromEntries(Object.entries(look).filter(([, part]) => part !== undefined));
}

/** The workbook's differential formats in order, each as the highlight it draws. */
export function differentialFormats(stylesXml: string, meter: WorkMeter = unmetered): DxfLook[] {
  const list = elementsOf(plainXmlMarkup(stylesXml, meter), "dxfs", meter)[0]?.content ?? "";
  return elementsOf(list, "dxf", meter)
    .slice(0, MAX_XLSX_DXFS)
    .map(({ content }) => highlightOf(content));
}
