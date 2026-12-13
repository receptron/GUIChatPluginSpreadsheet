// The differential formats of an opened workbook's styles.xml (`<dxfs>`), which its conditional formats draw
// with, as the highlight a rule here draws: fill, font colour, bold and italic. Only RGB colours read; a theme
// or indexed colour is left out of the look. Pure: the styles part's text in.

import { attributesOf, isOn } from "./xlsxDataTableImport";
import { elementsOf, elementsUpTo, firstElementOf } from "./xmlElements";
import { plainXmlMarkup } from "./xmlLexical";
import { unmetered, type WorkMeter } from "agentcalc/internal/workMeter";

/** The most differential formats read; a rule naming one past them draws nothing that reads. */
export const MAX_XLSX_DXFS = 4_096;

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
const emphasisOf = (font: string, tag: "b" | "i"): boolean | undefined => {
  const attributes = firstTag(font, tag);
  return attributes === undefined ? undefined : !attributes.has("val") || isOn(attributes.get("val"));
};

/** A dxf as a rule here draws it, or null when any part of it is one a rule here does not draw. */
export type DxfLook = HighlightSpec | null;

// The pattern types a highlight draws as one colour: Excel's own highlight writes none, a solid one names it.
const ONE_COLOUR_PATTERNS: ReadonlySet<string> = new Set(["", "solid"]);

/** A dxf's fill colour: a solid pattern draws its fgColor when it has one; Excel writes a highlight with no pattern
 *  type, drawn in bgColor. A theme or indexed colour there reads as none; null for a pattern or gradient. */
function fillOf(fill: string): string | undefined | null {
  const drawn = drawnFillColour(fill);
  return drawn === null ? null : rgbOf(drawn);
}

/** The colour element a dxf's fill draws in: undefined for no fill, null for a pattern or gradient. */
function drawnFillColour(fill: string): ReadonlyMap<string, string> | undefined | null {
  const pattern = firstTag(fill, "patternFill")?.get("patternType")?.trim() ?? "";
  if (pattern === "none") return undefined;
  if (!ONE_COLOUR_PATTERNS.has(pattern) || elementsOf(fill, "gradientFill").length > 0) return null;
  const foreground = firstTag(fill, "fgColor");
  return pattern === "solid" && foreground !== undefined ? foreground : firstTag(fill, "bgColor");
}

const BORDER_SIDES: ReadonlySet<string> = new Set(["left", "right", "top", "bottom", "diagonal", "start", "end", "vertical", "horizontal"]);
const NO_LINE: ReadonlySet<string> = new Set(["", "none"]);
const COLOUR_ELEMENTS: ReadonlySet<string> = new Set(["color", "fgColor", "bgColor"]);
// Every element a highlight here draws from: font colour, bold and italic, a fill, and border sides drawing no line.
const DRAWN_ELEMENTS: ReadonlySet<string> = new Set(["font", "b", "i", "fill", "patternFill", "gradientFill", "border", ...COLOUR_ELEMENTS, ...BORDER_SIDES]);
// A colour drawn as written is RGB alone: a theme, an index, automatic or a tint changes it.
const COLOUR_CHANGES = ["theme", "indexed", "auto", "tint"];
const ELEMENT = /<(?:[\w.-]+:)?([\w.-]+)\b([^>]*)>/g;

/** Whether one element of a dxf is one a highlight draws as written; its colours are judged where they are drawn. */
function drawnAsWritten(name: string, attributes: ReadonlyMap<string, string>): boolean {
  if (!DRAWN_ELEMENTS.has(name)) return false;
  return !BORDER_SIDES.has(name) || NO_LINE.has(attributes.get("style")?.trim() ?? "");
}

/** Whether a colour drawn is RGB alone, or there is none. */
const isPlainColour = (attributes: ReadonlyMap<string, string> | undefined | null): boolean =>
  attributes === undefined || attributes === null || (rgbOf(attributes) !== undefined && !COLOUR_CHANGES.some((key) => attributes.has(key)));

/** Whether every element of a dxf is one a highlight draws as written, and every colour it draws (the font's, the
 *  fill's) is RGB: a part it would lose makes the whole look one it cannot draw. A colour nothing draws (a solid
 *  fill's bgColor, a border side with no line) does not count. */
function drawsOnlyHighlight(dxf: string): boolean {
  const font = elementsOf(dxf, "font")[0]?.content ?? "";
  const fill = elementsOf(dxf, "fill")[0]?.content ?? "";
  const drawn = [firstTag(font, "color"), drawnFillColour(fill)];
  const elementsDrawn = [...dxf.matchAll(ELEMENT)].every(([, name = "", attributes = ""]) => drawnAsWritten(name, attributesOf(attributes)));
  return drawn.every(isPlainColour) && elementsDrawn && writtenOnce(dxf, font, fill);
}

/** Whether each part a look is read from is written at most once: the first of two would be read and the other lost. */
const writtenOnce = (dxf: string, font: string, fill: string): boolean =>
  [
    { markup: dxf, names: ["font", "fill", "border"] },
    { markup: font, names: ["color", "b", "i"] },
    { markup: fill, names: ["patternFill", "fgColor", "bgColor"] },
  ].every(({ markup, names }) => names.every((name) => elementsOf(markup, name).length <= 1));

/** One `<dxf>`'s content as a highlight (empty when it sets nothing that reads), or null for one it cannot draw. */
function highlightOf(dxf: string): DxfLook {
  const font = elementsOf(dxf, "font")[0]?.content ?? "";
  const fill = fillOf(elementsOf(dxf, "fill")[0]?.content ?? "");
  if (fill === null || !drawsOnlyHighlight(dxf)) return null;
  const look: HighlightSpec = { fill, color: rgbOf(firstTag(font, "color")), bold: emphasisOf(font, "b"), italic: emphasisOf(font, "i") };
  return Object.fromEntries(Object.entries(look).filter(([, part]) => part !== undefined));
}

/** The workbook's differential formats in order, each as the highlight it draws. */
export function differentialFormats(stylesXml: string, meter: WorkMeter = unmetered): DxfLook[] {
  const list = firstElementOf(plainXmlMarkup(stylesXml, meter), "dxfs", meter)?.content ?? "";
  return elementsUpTo(list, "dxf", MAX_XLSX_DXFS, meter).map(({ content }) => highlightOf(content));
}
