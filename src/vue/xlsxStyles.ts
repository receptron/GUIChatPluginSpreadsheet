/**
 * Cell styles written into an .xlsx package SheetJS made. Its community build writes number formats
 * only (one font, no fills, borders or alignment), so the written `styles.xml` gains a font, fill,
 * border and cell format for each distinct style, and each styled cell of a sheet's XML points at its
 * own, its number format kept. A styled blank, which SheetJS does not write, is written by it as a
 * placeholder and emptied here. A cell a protected sheet leaves unlocked gets `<protection locked="0"/>`
 * in its cell format the same way. Pure: XML text in, XML text out.
 */

import type { BorderSide, CellStyle } from "../core/cellStyle";
import { colourHex, type StyleColour } from "../core/styleColour";

/** What a cell's format carries: its style, and whether a protected sheet leaves it unlocked. */
export type CellLook = CellStyle & { unlocked?: true };

/** The styled cells of one sheet, by A1 address, and those of them that are blank. */
export interface SheetStyles {
  styled: ReadonlyMap<string, CellLook>;
  blanks: ReadonlySet<string>;
}

/** What the patch adds to `styles.xml`, grown as cells ask for new styles. */
interface StyleTable {
  baseXfs: string[];
  fonts: string[];
  fills: string[];
  borders: string[];
  xfs: string[];
  /** Each new cell format's index, by its number format and style. */
  xfIndex: Map<string, number>;
  counts: { fonts: number; fills: number; borders: number };
}

const NUMBER_FORMAT_ID = /numFmtId="(\d+)"/;
const XF = /<xf\b[^>]*?(?:\/>|>[\s\S]*?<\/xf>)/g;
const CELL = /<c r="([A-Z]+\d+)"([^>]*?)(\/>|>[\s\S]*?<\/c>)/g;
const STYLE_ATTRIBUTE = /\s+s="\d+"/;
const STYLE_INDEX = /\ss="(\d+)"/;
const COUNT = /count="(\d+)"/;
// SheetJS's own default font, which a styled font repeats where the style gives no face or size of its own.
const DEFAULT_FONT_SIZE = 12;
const DEFAULT_FACE_NAME = "Calibri";
const DEFAULT_FACE_PARTS = '<family val="2"/><scheme val="minor"/>';
const DEFAULT_FONT_COLOUR = '<color theme="1"/>';
const VERTICAL: Readonly<Record<NonNullable<CellStyle["valign"]>, string>> = { top: "top", middle: "center", bottom: "bottom" };

// The order a border's sides are written in (CT_Border).
const XML_SIDE_ORDER = ["left", "right", "top", "bottom"] as const satisfies readonly BorderSide[];

const argb = (colour: StyleColour): string => `FF${colourHex(colour).slice(1).toUpperCase()}`;

/** The element `tag` of `xml`, whole, or "" when it has none. */
const elementOf = (xml: string, tag: string): string => new RegExp(`<${tag}\\b[^>]*?(?:/>|>[\\s\\S]*?</${tag}>)`).exec(xml)?.[0] ?? "";

const countOf = (xml: string, tag: string): number => Number(COUNT.exec(elementOf(xml, tag))?.[1] ?? 0);

function newTable(stylesXml: string): StyleTable {
  const baseXfs = elementOf(stylesXml, "cellXfs").match(XF) ?? [];
  const counts = { fonts: countOf(stylesXml, "fonts"), fills: countOf(stylesXml, "fills"), borders: countOf(stylesXml, "borders") };
  return { baseXfs, fonts: [], fills: [], borders: [], xfs: [], xfIndex: new Map(), counts };
}

/** Whether a style sets a part of the font, so its cells need a font of their own. */
const setsFont = (style: CellStyle): boolean =>
  Boolean(style.bold || style.italic || style.color || style.font || style.size || style.underline || style.strike);

/** Where a font names its face: `name` in a cell format's font, `rFont` in a run of rich text. */
export type FaceTag = "name" | "rFont";

// A face of its own drops `scheme`, which would have Excel draw the theme's face over the name.
const faceXml = (font: string | undefined, tag: FaceTag): string =>
  font === undefined ? `<${tag} val="${DEFAULT_FACE_NAME}"/>${DEFAULT_FACE_PARTS}` : `<${tag} val="${font}"/>`;

/** A font's parts in CT_Font's (and CT_RPrElt's) order: b, i, strike, u, sz, color, then the face named by `tag`. */
export function fontPartsXml(style: CellStyle, tag: FaceTag): string {
  const colour = style.color === undefined ? DEFAULT_FONT_COLOUR : `<color rgb="${argb(style.color)}"/>`;
  const underline = style.underline === "double" ? '<u val="double"/>' : style.underline === "single" ? "<u/>" : "";
  const marks = `${style.bold ? "<b/>" : ""}${style.italic ? "<i/>" : ""}${style.strike ? "<strike/>" : ""}${underline}`;
  return `${marks}<sz val="${style.size ?? DEFAULT_FONT_SIZE}"/>${colour}${faceXml(style.font, tag)}`;
}

const fontXml = (style: CellStyle): string => `<font>${fontPartsXml(style, "name")}</font>`;

const fillXml = (fill: StyleColour): string =>
  `<fill><patternFill patternType="solid"><fgColor rgb="${argb(fill)}"/><bgColor indexed="64"/></patternFill></fill>`;

function borderXml(style: CellStyle): string {
  const sides = XML_SIDE_ORDER.map((side) => {
    const line = style.border?.[side];
    return line === undefined ? `<${side}/>` : `<${side} style="${line}"><color auto="1"/></${side}>`;
  });
  return `<border>${sides.join("")}<diagonal/></border>`;
}

function alignmentXml(style: CellStyle): string {
  const attributes = [
    ...(style.align ? [`horizontal="${style.align}"`] : []),
    ...(style.valign ? [`vertical="${VERTICAL[style.valign]}"`] : []),
    ...(style.wrap ? ['wrapText="1"'] : []),
    ...(style.indent ? [`indent="${style.indent}"`] : []),
    ...(style.rotate ? [`textRotation="${style.rotate}"`] : []),
  ];
  return attributes.length === 0 ? "" : `<alignment ${attributes.join(" ")}/>`;
}

/** The index of `xml` in a list the table grows, starting after the `existing` entries already written. */
function indexIn(list: string[], existing: number, xml: string): number {
  const found = list.indexOf(xml);
  if (found !== -1) return existing + found;
  list.push(xml);
  return existing + list.length - 1;
}

const UNLOCKED_XML = '<protection locked="0"/>';

function xfXml(table: StyleTable, numberFormatId: string, style: CellLook): string {
  const fontId = setsFont(style) ? indexIn(table.fonts, table.counts.fonts, fontXml(style)) : 0;
  const fillId = style.fill === undefined ? 0 : indexIn(table.fills, table.counts.fills, fillXml(style.fill));
  const borderId = style.border === undefined ? 0 : indexIn(table.borders, table.counts.borders, borderXml(style));
  const alignment = alignmentXml(style);
  const applied = [...(alignment === "" ? [] : [' applyAlignment="1"']), ...(style.unlocked ? [' applyProtection="1"'] : [])].join("");
  const opening = `<xf numFmtId="${numberFormatId}" fontId="${fontId}" fillId="${fillId}" borderId="${borderId}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"${applied}`;
  // CT_Xf orders its children: alignment, then protection.
  const children = `${alignment}${style.unlocked ? UNLOCKED_XML : ""}`;
  return children === "" ? `${opening}/>` : `${opening}>${children}</xf>`;
}

/** The cell format for a cell that had format `baseIndex`, now also in `style`. */
function xfFor(table: StyleTable, baseIndex: number, style: CellLook): number {
  const numberFormatId = NUMBER_FORMAT_ID.exec(table.baseXfs[baseIndex] ?? "")?.[1] ?? "0";
  const key = `${numberFormatId}|${JSON.stringify(style)}`;
  const known = table.xfIndex.get(key);
  if (known !== undefined) return known;
  const index = indexIn(table.xfs, table.baseXfs.length, xfXml(table, numberFormatId, style));
  table.xfIndex.set(key, index);
  return index;
}

/** `sheetXml` with each styled cell pointing at its cell format, and each blank one emptied. */
function patchSheet(table: StyleTable, sheetXml: string, styles: SheetStyles): string {
  return sheetXml.replace(CELL, (whole, ref: string, attributes: string, rest: string) => {
    const style = styles.styled.get(ref);
    if (style === undefined) return whole;
    const index = xfFor(table, Number(STYLE_INDEX.exec(attributes)?.[1] ?? 0), style);
    if (styles.blanks.has(ref)) return `<c r="${ref}" s="${index}"/>`;
    return `<c r="${ref}"${attributes.replace(STYLE_ATTRIBUTE, "")} s="${index}"${rest}`;
  });
}

/** `stylesXml` with the list element `tag` grown by `added`. */
function grown(stylesXml: string, tag: string, added: readonly string[]): string {
  const element = elementOf(stylesXml, tag);
  if (added.length === 0 || element === "") return stylesXml;
  const count = countOf(stylesXml, tag) + added.length;
  const body = element.replace(new RegExp(`^<${tag}\\b[^>]*?(?:/>|>)`), "").replace(new RegExp(`</${tag}>$`), "");
  return stylesXml.replace(element, () => `<${tag} count="${count}">${body}${added.join("")}</${tag}>`);
}

/** The package's `styles.xml` and sheet XMLs with every sheet's styled cells written. */
export function withCellStylesXml(
  stylesXml: string,
  sheetXmls: readonly string[],
  sheetStyles: readonly SheetStyles[],
): { stylesXml: string; sheetXmls: string[] } {
  const table = newTable(stylesXml);
  const sheets = sheetXmls.map((xml, index) => {
    const styles = sheetStyles[index];
    return styles === undefined || styles.styled.size === 0 ? xml : patchSheet(table, xml, styles);
  });
  const lists: [string, string[]][] = [
    ["fonts", table.fonts],
    ["fills", table.fills],
    ["borders", table.borders],
    ["cellXfs", table.xfs],
  ];
  return { stylesXml: lists.reduce((xml, [tag, added]) => grown(xml, tag, added), stylesXml), sheetXmls: sheets };
}
