// The cell formats of an opened workbook's styles.xml (`<cellXfs>`), each as the style a cell here takes (`s`):
// its font (xlsxFontImport.ts), its solid fill, its alignment, indent, rotation and wrapping, and its borders in the
// lines a style here draws. What a format sets that a style here cannot hold is told, so the reply can say so. Pure.

import { attributesOf, isOn } from "./xlsxDataTableImport";
import { elementsOf, elementsUpTo, firstElementOf } from "./xmlElements";
import { plainXmlMarkup } from "./xmlLexical";
import { BORDER_LINES, BORDER_SIDES, type BorderLine, type CellBorder, type CellStyle } from "./cellStyle";
import type { StyleColour } from "./styleColour";
import { readIndent, readRotation } from "./styleTextParts";
import { faceStyle, fontDrops, fontOf, type Font } from "./xlsxFontImport";
import { firstTag, rgbOf } from "./xlsxStyleXml";
import { unmetered, type WorkMeter } from "agentcalc/internal/workMeter";

/** The most fonts, fills, borders or cell formats read from a file; a cell naming one past them takes no style, and is named. */
export const MAX_STYLE_ENTRIES = 65_536;

/** What a cell format sets that a style here does not hold. */
export type StyleLoss = "font" | "colour" | "border" | "alignment";

/** A cell format as a style here (null when it sets nothing that reads), and what it sets that is not kept. */
export interface ImportedFormat {
  style: CellStyle | null;
  lost: StyleLoss[];
}

const HORIZONTAL: Readonly<Record<string, CellStyle["align"]>> = { left: "left", center: "center", right: "right", justify: "justify" };
const VERTICAL: Readonly<Record<string, CellStyle["valign"]>> = { top: "top", center: "middle", bottom: "bottom" };
// The horizontal alignments that set nothing: none, and Excel's default.
const PLAIN_HORIZONTAL = new Set(["", "general"]);
const ELEMENT = /<([A-Za-z][\w.:-]*)([^>]*)>/g;
const BORDER_READ = new Set(["border", "color", ...BORDER_SIDES]);
const ALIGNMENT_READ = new Set(["horizontal", "vertical", "wrapText", "indent", "textRotation"]);
// A border line's colours that draw as a style here draws every line: automatic, the system's foreground, black.
const PLAIN_LINE_COLOUR = /^(?:ff)?000000$/i;
const SYSTEM_FOREGROUND = "64";

/** A fill's solid colour, and whether it sets a pattern or colour a style here lacks. */
function fillOf(fill: string): { fill?: StyleColour; lost: StyleLoss[] } {
  if (elementsOf(fill, "gradientFill").length > 0) return { lost: ["colour"] };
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
  const lost = lines.some((line) => line !== "none" && !isBorderLine(line)) || drawsOtherLine(border) || drawsInColour(border);
  return { ...(Object.keys(drawn).length === 0 ? {} : { border: drawn }), lost: lost ? ["border"] : [] };
}

/** Whether a border draws a line other than its four sides: a diagonal, or start, end, vertical or horizontal. */
const drawsOtherLine = (border: string): boolean =>
  [...border.matchAll(ELEMENT)].some(
    ([, name = "", attributes = ""]) => !BORDER_READ.has(name) && (attributesOf(attributes).get("style")?.trim() ?? "none") !== "none",
  );

/** Whether a side drawn has a colour other than the plain one every line here takes. */
function drawsInColour(border: string): boolean {
  return BORDER_SIDES.some((side) => {
    const [found] = elementsOf(border, side);
    if (found === undefined || (attributesOf(found.attributes).get("style")?.trim() ?? "none") === "none") return false;
    const colour = firstTag(found.content, "color");
    if (colour === undefined || isOn(colour.get("auto")) || colour.get("indexed") === SYSTEM_FOREGROUND) return false;
    return !PLAIN_LINE_COLOUR.test(colour.get("rgb")?.trim() ?? "") || Number(colour.get("tint") ?? "0") !== 0;
  });
}

/** An alignment's indent and rotation as a style here (none for 0), and whether either is one a style cannot hold. */
function indentAndRotation(attributes: ReadonlyMap<string, string>): { style: CellStyle; unread: boolean } {
  const indent = readIndent(Number(attributes.get("indent")?.trim() ?? "0"));
  const rotate = readRotation(Number(attributes.get("textRotation")?.trim() ?? "0"));
  const style: CellStyle = { ...(indent ? { indent } : {}), ...(rotate ? { rotate } : {}) };
  return { style, unread: indent === null || rotate === null };
}

/** A format's alignment as a style here, and whether it sets one a style here lacks (fill, shrink to fit, reading order…). */
function alignmentOf(xf: string): { style: CellStyle; lost: StyleLoss[] } {
  const attributes = firstTag(xf, "alignment") ?? new Map<string, string>();
  const [horizontal, vertical] = [attributes.get("horizontal")?.trim() ?? "", attributes.get("vertical")?.trim() ?? ""];
  const [align, valign] = [HORIZONTAL[horizontal], VERTICAL[vertical]];
  const turned = indentAndRotation(attributes);
  const style: CellStyle = {
    ...(align === undefined ? {} : { align }),
    ...(valign === undefined ? {} : { valign }),
    ...(isOn(attributes.get("wrapText")) ? { wrap: true } : {}),
    ...turned.style,
  };
  const unread = (align === undefined && !PLAIN_HORIZONTAL.has(horizontal)) || (valign === undefined && vertical !== "") || turned.unread;
  const other = [...attributes].some(([key, value]) => !ALIGNMENT_READ.has(key) && !["0", "false"].includes(value.trim()));
  return { style, lost: unread || other ? ["alignment"] : [] };
}

/** The entries of one list element (`fonts`, `fills`…) of the styles part, each its content. */
const listOf = (markup: string, list: string, entry: string, meter: WorkMeter): string[] =>
  elementsUpTo(firstElementOf(markup, list, meter)?.content ?? "", entry, MAX_STYLE_ENTRIES, meter).map(
    ({ attributes, content }) => `<${entry} ${attributes}>${content}</${entry}>`,
  );

/** What `font` sets that a style here lacks, beside the default font: a font part, or a theme or indexed colour. */
function fontLost(font: Font | undefined, plain: Font | undefined): StyleLoss[] {
  const drops = fontDrops(font, plain);
  const parts: [boolean, StyleLoss][] = [
    [drops.font, "font"],
    [drops.colour, "colour"],
  ];
  return parts.filter(([dropped]) => dropped).map(([, loss]) => loss);
}

/** `style` without its empty parts, or null when nothing is left. */
const orNull = (style: CellStyle): CellStyle | null => (Object.keys(style).length === 0 ? null : style);

/** A format's part and the loss its not being kept is told as, with the flag that says whether the part applies. */
const APPLIED_PARTS = [
  { flag: "applyFont", id: "fontId", loss: "font" },
  { flag: "applyFill", id: "fillId", loss: "colour" },
  { flag: "applyBorder", id: "borderId", loss: "border" },
  { flag: "applyAlignment", id: "alignment", loss: "alignment" },
] satisfies { flag: string; id: string; loss: StyleLoss }[];
type AppliedPart = (typeof APPLIED_PARTS)[number]["id"];

/** An alignment's attributes in one order, so two writing the same settings in another order compare equal. */
const alignmentKey = (attributes: ReadonlyMap<string, string> | undefined): string =>
  [...(attributes ?? [])]
    .map(([name, value]) => `${name}=${value.trim()}`)
    .toSorted()
    .join(";");

/** A list index as the number it names (`01` is `1`), or as written when it is none. */
const indexKey = (written: string): string => {
  const index = Number(written);
  return Number.isSafeInteger(index) ? String(index) : written;
};

/**
 * The parts of a format turned off (`applyFont="0"`…) that differ from its cell style's: whether Excel then draws the
 * format's part or the cell style's is not settled, so neither is kept and the part is named.
 */
function unsettledParts(xf: string, parent: string): Set<AppliedPart> {
  const [own, inherited] = [xfAttributes(xf), xfAttributes(parent)];
  const partOf = (markup: string, attributes: ReadonlyMap<string, string>, id: AppliedPart): string =>
    id === "alignment" ? alignmentKey(firstTag(markup, "alignment")) : indexKey(attributes.get(id) ?? "0");
  const unsettled = APPLIED_PARTS.filter(({ flag, id }) => {
    const value = own.get(flag);
    return value !== undefined && !isOn(value) && partOf(xf, own, id) !== partOf(parent, inherited, id);
  });
  return new Set(unsettled.map(({ id }) => id));
}

const xfAttributes = (xf: string): Map<string, string> => attributesOf(/^<xf\b([^>]*)>/.exec(xf)?.[1] ?? "");

interface StyleLists {
  fonts: Font[];
  fills: ReturnType<typeof fillOf>[];
  borders: ReturnType<typeof borderOf>[];
  parents: string[];
}

/** The parts whose font, fill or border a format names past the ones the styles part lists: Excel draws something there
 *  this file does not say, so the part is named. */
function unlistedParts(attributes: ReadonlyMap<string, string>, lists: StyleLists): StyleLoss[] {
  const sizes: Record<string, number> = { fontId: lists.fonts.length, fillId: lists.fills.length, borderId: lists.borders.length };
  return APPLIED_PARTS.filter(({ id }) => {
    const at = Number(attributes.get(id) ?? "0");
    return id in sizes && Number.isSafeInteger(at) && at >= (sizes[id] ?? 0) && at > 0;
  }).map(({ loss }) => loss);
}

/** The fill and border parts of a format's style, where its fill and border give them. */
const fillAndBorder = (fill: Partial<ReturnType<typeof fillOf>>, border: Partial<ReturnType<typeof borderOf>>): CellStyle => ({
  ...(fill.fill === undefined ? {} : { fill: fill.fill }),
  ...(border.border === undefined ? {} : { border: border.border }),
});

/** One `<cellXfs>` format as the style a cell taking it has here. */
function formatOf(xf: string, lists: StyleLists): ImportedFormat {
  const attributes = xfAttributes(xf);
  const unsettled = unsettledParts(xf, lists.parents[Number(attributes.get("xfId") ?? "0")] ?? "<xf/>");
  const entry = <T>(list: T[], id: AppliedPart): T | undefined => (unsettled.has(id) ? undefined : list[Number(attributes.get(id) ?? "0")]);
  const unlisted = unlistedParts(attributes, lists);
  const font = entry(lists.fonts, "fontId");
  const fill = entry(lists.fills, "fillId") ?? { lost: [] };
  const border = entry(lists.borders, "borderId") ?? { lost: [] };
  const alignment = unsettled.has("alignment") ? { style: {}, lost: [] } : alignmentOf(xf);
  const style = { ...font?.style, ...faceStyle(font, lists.fonts[0]), ...fillAndBorder(fill, border), ...alignment.style };
  const named = APPLIED_PARTS.filter(({ id }) => unsettled.has(id)).map(({ loss }) => loss);
  const lost = [...new Set([...fontLost(font, lists.fonts[0]), ...fill.lost, ...border.lost, ...alignment.lost, ...named, ...unlisted])];
  return { style: orNull(style), lost };
}

/** Each `<cellXfs>` format of `stylesXml`, in order, as the style a cell taking it has here. */
export function cellFormats(stylesXml: string, meter: WorkMeter = unmetered): ImportedFormat[] {
  const markup = plainXmlMarkup(stylesXml, meter);
  const lists: StyleLists = {
    fonts: listOf(markup, "fonts", "font", meter).map(fontOf),
    fills: listOf(markup, "fills", "fill", meter).map(fillOf),
    borders: listOf(markup, "borders", "border", meter).map(borderOf),
    parents: listOf(markup, "cellStyleXfs", "xf", meter),
  };
  return listOf(markup, "cellXfs", "xf", meter).map((xf) => formatOf(xf, lists));
}

// The default font the Download writes (src/vue/xlsxStyles.ts): Calibri 12 in the theme's text colour.
const DOWNLOAD_FONT = { name: "calibri", size: "12", otherColour: "1||" };

/** Whether the workbook's default font, which every cell takes, is other than the one the Download writes. */
export function changesDefaultFont(stylesXml: string, meter: WorkMeter = unmetered): boolean {
  const [font] = listOf(plainXmlMarkup(stylesXml, meter), "fonts", "font", meter).map(fontOf);
  if (font === undefined) return false;
  const differs = (part: "name" | "size"): boolean => font.face[part] !== undefined && font.face[part] !== DOWNLOAD_FONT[part];
  const colour = font.otherColour !== "" && font.otherColour !== DOWNLOAD_FONT.otherColour;
  return font.more || differs("name") || differs("size") || colour || Object.keys(font.style).length > 0;
}
