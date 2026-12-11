// The cell formats of an opened workbook's styles.xml (`<cellXfs>`), each as the style a cell here takes (`s`):
// bold, italic and RGB colour of its font, its solid fill, its alignment and wrapping, and its borders in the lines a
// style here draws. What a format sets that a style here cannot hold is told, so the reply can say so. Pure.

import { attributesOf, isOn } from "./xlsxDataTableImport";
import { elementsOf } from "./xmlElements";
import { plainXmlMarkup } from "./xmlLexical";
import { BORDER_LINES, BORDER_SIDES, type BorderLine, type CellBorder, type CellStyle } from "./cellStyle";
import { readColour, type StyleColour } from "./styleColour";
import { unmetered, type WorkMeter } from "./workMeter";

/** The most fonts, fills, borders or cell formats read from a file; a cell naming one past them takes no style. */
const MAX_STYLE_ENTRIES = 65_536;

/** What a cell format sets that a style here does not hold. */
export type StyleLoss = "font" | "colour" | "border" | "alignment";

/** A cell format as a style here (null when it sets nothing that reads), and what it sets that is not kept. */
export interface ImportedFormat {
  style: CellStyle | null;
  lost: StyleLoss[];
}

interface Font {
  style: CellStyle;
  /** Its name and size where it gives them, told apart from the workbook's default font's; one left out is the default's. */
  face: { name?: string; size?: string };
  /** Its colour when that is no RGB one (a theme or indexed colour), told apart from the default font's; "" for none. */
  otherColour: string;
}

const ARGB = /^(?:[0-9a-f]{2})?([0-9a-f]{6})$/i;
const HORIZONTAL: Readonly<Record<string, CellStyle["align"]>> = { left: "left", center: "center", right: "right" };
const VERTICAL: Readonly<Record<string, CellStyle["valign"]>> = { top: "top", center: "middle", bottom: "bottom" };
// The horizontal alignments that set nothing: none, and Excel's default.
const PLAIN_HORIZONTAL = new Set(["", "general"]);

/** The first `name` element's attributes in `markup`, if any. */
function firstTag(markup: string, name: string): Map<string, string> | undefined {
  const [found] = elementsOf(markup, name);
  return found === undefined ? undefined : attributesOf(found.attributes);
}

/** A `<color>`'s RGB as `#rrggbb`; undefined for a theme, indexed or automatic colour, or none. */
function rgbOf(attributes: ReadonlyMap<string, string> | undefined): StyleColour | undefined {
  const hex = ARGB.exec(attributes?.get("rgb")?.trim() ?? "")?.[1];
  return hex === undefined ? undefined : (readColour(`#${hex}`) ?? undefined);
}

/** A `<color>` that names a colour other than RGB (a theme or indexed one), as text; "" for an RGB, automatic or no colour. */
function otherColourOf(attributes: ReadonlyMap<string, string> | undefined): string {
  if (attributes === undefined || rgbOf(attributes) !== undefined || isOn(attributes.get("auto"))) return "";
  return `${attributes.get("theme") ?? ""}|${attributes.get("indexed") ?? ""}|${attributes.get("tint") ?? ""}`;
}

/** Whether a font's `<b>` or `<i>` is on: present without `val`, or with a true one. */
function isSet(font: string, tag: "b" | "i"): boolean {
  const attributes = firstTag(font, tag);
  return attributes !== undefined && (!attributes.has("val") || isOn(attributes.get("val")));
}

function fontOf(font: string): Font {
  const colour = firstTag(font, "color");
  const color = rgbOf(colour);
  const [name, size] = [firstTag(font, "name")?.get("val")?.trim(), firstTag(font, "sz")?.get("val")?.trim()];
  const face = { ...(name === undefined ? {} : { name: name.toLowerCase() }), ...(size === undefined ? {} : { size: String(Number(size)) }) };
  const style: CellStyle = {
    ...(isSet(font, "b") ? { bold: true } : {}),
    ...(isSet(font, "i") ? { italic: true } : {}),
    ...(color === undefined ? {} : { color }),
  };
  return { style, face, otherColour: otherColourOf(colour) };
}

/** A fill's solid colour, and whether it sets a pattern or colour a style here lacks. */
function fillOf(fill: string): { fill?: StyleColour; lost: StyleLoss[] } {
  const pattern = firstTag(fill, "patternFill")?.get("patternType")?.trim() ?? "none";
  if (pattern === "none" || pattern === "gray125") return { lost: [] };
  const colour = rgbOf(firstTag(fill, "fgColor"));
  return pattern === "solid" && colour !== undefined ? { fill: colour, lost: [] } : { lost: ["colour"] };
}

const isBorderLine = (line: string): line is BorderLine => BORDER_LINES.some((known) => known === line);

/** A border's sides in the lines a style here draws, and whether it sets another line or a diagonal. */
function borderOf(border: string): { border?: CellBorder; lost: StyleLoss[] } {
  const drawn: CellBorder = {};
  const lines = BORDER_SIDES.map((side) => {
    const line = firstTag(border, side)?.get("style")?.trim() ?? "none";
    if (isBorderLine(line)) drawn[side] = line;
    return line;
  });
  const lost = lines.some((line) => line !== "none" && !isBorderLine(line)) || (firstTag(border, "diagonal")?.get("style") ?? "none") !== "none";
  return { ...(Object.keys(drawn).length === 0 ? {} : { border: drawn }), lost: lost ? ["border"] : [] };
}

/** A format's alignment as a style here, and whether it sets one a style here lacks (justify, indent, rotation…). */
function alignmentOf(xf: string): { style: CellStyle; lost: StyleLoss[] } {
  const attributes = firstTag(xf, "alignment") ?? new Map<string, string>();
  const [horizontal, vertical] = [attributes.get("horizontal")?.trim() ?? "", attributes.get("vertical")?.trim() ?? ""];
  const [align, valign] = [HORIZONTAL[horizontal], VERTICAL[vertical]];
  const style: CellStyle = {
    ...(align === undefined ? {} : { align }),
    ...(valign === undefined ? {} : { valign }),
    ...(isOn(attributes.get("wrapText")) ? { wrap: true } : {}),
  };
  const unread = (align === undefined && !PLAIN_HORIZONTAL.has(horizontal)) || (valign === undefined && vertical !== "");
  const other = ["indent", "textRotation", "shrinkToFit"].some((key) => (attributes.get(key) ?? "0") !== "0" && attributes.get(key) !== "false");
  return { style, lost: unread || other ? ["alignment"] : [] };
}

/** The entries of one list element (`fonts`, `fills`…) of the styles part, each its content. */
const listOf = (markup: string, list: string, entry: string, meter: WorkMeter): string[] =>
  elementsOf(elementsOf(markup, list, meter)[0]?.content ?? "", entry, meter)
    .slice(0, MAX_STYLE_ENTRIES)
    .map(({ attributes, content }) => `<${entry} ${attributes}>${content}</${entry}>`);

/** What `font` sets that a style here lacks: a face or size, or a theme or indexed colour, other than the default font's. */
function fontLost(font: Font | undefined, plain: Font | undefined): StyleLoss[] {
  if (font === undefined || plain === undefined) return [];
  const colour = font.otherColour !== "" && font.otherColour !== plain.otherColour;
  const differs = (part: "name" | "size"): boolean => font.face[part] !== undefined && font.face[part] !== plain.face[part];
  const lost: StyleLoss[] = differs("name") || differs("size") ? ["font"] : [];
  return colour ? [...lost, "colour"] : lost;
}

/** `style` without its empty parts, or null when nothing is left. */
const orNull = (style: CellStyle): CellStyle | null => (Object.keys(style).length === 0 ? null : style);

/** Each `<cellXfs>` format of `stylesXml`, in order, as the style a cell taking it has here. */
export function cellFormats(stylesXml: string, meter: WorkMeter = unmetered): ImportedFormat[] {
  const markup = plainXmlMarkup(stylesXml, meter);
  const fonts = listOf(markup, "fonts", "font", meter).map(fontOf);
  const fills = listOf(markup, "fills", "fill", meter).map(fillOf);
  const borders = listOf(markup, "borders", "border", meter).map(borderOf);
  const plain = fonts[0];
  return listOf(markup, "cellXfs", "xf", meter).map((xf) => {
    const attributes = attributesOf(/^<xf\b([^>]*)>/.exec(xf)?.[1] ?? "");
    const font = fonts[Number(attributes.get("fontId") ?? "0")];
    const fill = fills[Number(attributes.get("fillId") ?? "0")] ?? { lost: [] };
    const border = borders[Number(attributes.get("borderId") ?? "0")] ?? { lost: [] };
    const alignment = alignmentOf(xf);
    const style = {
      ...font?.style,
      ...(fill.fill === undefined ? {} : { fill: fill.fill }),
      ...(border.border === undefined ? {} : { border: border.border }),
      ...alignment.style,
    };
    const lost = [...new Set([...fontLost(font, plain), ...fill.lost, ...border.lost, ...alignment.lost])];
    return { style: orNull(style), lost };
  });
}
