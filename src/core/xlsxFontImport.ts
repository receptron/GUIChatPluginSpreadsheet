// The fonts of an opened workbook's styles.xml (`<fonts>`), each as the parts of a cell style it gives: bold, italic,
// an RGB colour, a single or double underline and strike-through, and its face and size where they differ from the
// workbook's default font, which every cell takes. What a font sets that a style here cannot hold is told. Pure.

import { attributesOf, isOn } from "./xlsxDataTableImport";
import type { CellStyle } from "./cellStyle";
import { readFontName, readFontSize, readUnderline } from "./styleTextParts";
import { firstTag, otherColourOf, rgbOf } from "./xlsxStyleXml";
import { decodedCharacters } from "./xmlCodedCharacters";

export interface Font {
  style: CellStyle;
  /** Whether it sets a part a style here does not draw (an accounting underline, superscript, outline…). */
  more: boolean;
  /** Its name and size where it gives them, told apart from the workbook's default font's; one left out is the default's. */
  face: { name?: string; size?: string };
  /** Its face and size as a style here keeps them; left out where it gives none or one a style cannot hold. */
  kept: Pick<CellStyle, "font" | "size">;
  /** Its colour when that is no RGB one (a theme or indexed colour), told apart from the default font's; "" for none. */
  otherColour: string;
}

const ELEMENT = /<([A-Za-z][\w.:-]*)([^>]*)>/g;
// The parts of a font a style here keeps or that only choose its face; any other part changes how its text is drawn.
const FONT_READ = new Set(["font", "rPr", "b", "i", "u", "strike", "color", "name", "rFont", "sz", "family", "scheme", "charset"]);
// A part's name without its namespace prefix (`x:u` is `u`).
const localName = (name: string): string => name.slice(name.lastIndexOf(":") + 1);
// The values that turn a font part off (`<u val="none"/>`, `<strike val="0"/>`, `<vertAlign val="baseline"/>`).
const OFF_VALUES = new Set(["0", "false", "none", "baseline"]);
// An underline written without `val` is a single one.
const PLAIN_UNDERLINE = "single";

/** Whether a font's `<b>`, `<i>` or `<strike>` is on: present without `val`, or with a true one. */
function isSet(font: string, tag: "b" | "i" | "strike"): boolean {
  const attributes = firstTag(font, tag);
  return attributes !== undefined && (!attributes.has("val") || isOn(attributes.get("val")));
}

/** A font's `<u>` as the value it names, lower case: "" for none or one turned off. */
function underlineValue(font: string): string {
  const attributes = firstTag(font, "u");
  const value = attributes === undefined ? "none" : (attributes.get("val")?.trim() ?? PLAIN_UNDERLINE);
  return OFF_VALUES.has(value.toLowerCase()) ? "" : value;
}

/** Whether a font is drawn in the theme's heading font (`<scheme val="major"/>`), not the body font the Download writes. */
const isHeadingFont = (font: string): boolean => firstTag(font, "scheme")?.get("val")?.trim().toLowerCase() === "major";

/** Whether a font sets a part a style here does not draw: any part but those it reads, unless turned off. */
function setsOtherFontPart(font: string): boolean {
  return [...font.matchAll(ELEMENT)].some(([, name = "", attributes = ""]) => {
    if (FONT_READ.has(localName(name))) return false;
    const value = attributesOf(attributes).get("val");
    return value === undefined || !OFF_VALUES.has(value.trim().toLowerCase());
  });
}

/** A font's face and size as written, and as a style here keeps them; a run of rich text names its face with `rFont`. */
function faceOf(font: string): Pick<Font, "face" | "kept"> {
  const written = (firstTag(font, "name") ?? firstTag(font, "rFont"))?.get("val");
  const name = written === undefined ? undefined : decodedCharacters(written).trim();
  const size = firstTag(font, "sz")?.get("val")?.trim();
  const [keptName, keptSize] = [readFontName(name), readFontSize(Number(size))];
  return {
    face: { ...(name === undefined ? {} : { name: name.toLowerCase() }), ...(size === undefined ? {} : { size: String(Number(size)) }) },
    kept: { ...(keptName === null ? {} : { font: keptName }), ...(keptSize === null ? {} : { size: keptSize }) },
  };
}

export function fontOf(font: string): Font {
  const colour = firstTag(font, "color");
  const color = rgbOf(colour);
  const underlineRaw = underlineValue(font);
  const underline = readUnderline(underlineRaw);
  const style: CellStyle = {
    ...(isSet(font, "b") ? { bold: true } : {}),
    ...(isSet(font, "i") ? { italic: true } : {}),
    ...(color === undefined ? {} : { color }),
    ...(underline === null ? {} : { underline }),
    ...(isSet(font, "strike") ? { strike: true } : {}),
  };
  const more = setsOtherFontPart(font) || isHeadingFont(font) || (underlineRaw !== "" && underline === null);
  return { style, more, ...faceOf(font), otherColour: otherColourOf(colour) };
}

/** Whether `font` gives a face or size (`part`) other than the default font's. */
const differs = (font: Font, plain: Font | undefined, part: "name" | "size"): boolean => font.face[part] !== undefined && font.face[part] !== plain?.face[part];

/** The face and size `font` gives a cell beyond the default font's, as far as a style here holds them. */
export function faceStyle(font: Font | undefined, plain: Font | undefined): CellStyle {
  if (font === undefined) return {};
  const { font: name, size } = font.kept;
  return {
    ...(differs(font, plain, "name") && name !== undefined ? { font: name } : {}),
    ...(differs(font, plain, "size") && size !== undefined ? { size } : {}),
  };
}

/** What `font` sets that a style here does not keep: another part of the font, or a theme or indexed colour, beside the default's. */
export function fontDrops(font: Font | undefined, plain: Font | undefined): { font: boolean; colour: boolean } {
  if (font === undefined || plain === undefined) return { font: false, colour: false };
  const unkept = (part: "name" | "size", key: "font" | "size"): boolean => differs(font, plain, part) && font.kept[key] === undefined;
  return { font: font.more || unkept("name", "font") || unkept("size", "size"), colour: font.otherColour !== "" && font.otherColour !== plain.otherColour };
}
