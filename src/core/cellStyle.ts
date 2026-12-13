// A cell's style (`s`) as written by a tool call, a saved file or a hand edit, read into the fixed
// vocabulary the View and the Excel download draw. A part that cannot be read is dropped and named,
// never the whole workbook: a style only decorates, and refusing data over a typo would hide it. Pure.

import { isRecord } from "agentcalc/internal/guards";
import { readColour, type StyleColour } from "./styleColour";
import { cutJson, cutText } from "./cutText";
import { readFontName, readFontSize, readIndent, readRotation, readUnderline, type Underline } from "./styleTextParts";

export const BORDER_LINES = ["thin", "medium", "thick", "double"] as const;
export type BorderLine = (typeof BORDER_LINES)[number];
export const BORDER_SIDES = ["top", "right", "bottom", "left"] as const;
export type BorderSide = (typeof BORDER_SIDES)[number];
export type CellBorder = Partial<Record<BorderSide, BorderLine>>;

const ALIGNS = ["left", "center", "right", "justify"] as const;
const VALIGNS = ["top", "middle", "bottom"] as const;

export interface CellStyle {
  bold?: boolean;
  italic?: boolean;
  wrap?: boolean;
  /** Text colour. */
  color?: StyleColour;
  /** Background colour. */
  fill?: StyleColour;
  align?: (typeof ALIGNS)[number];
  valign?: (typeof VALIGNS)[number];
  border?: CellBorder;
  /** Font face name; a face the browser lacks draws in the card's own. */
  font?: string;
  /** Font size in points. */
  size?: number;
  underline?: Underline;
  strike?: boolean;
  /** Indent in levels, from the side the text starts on. */
  indent?: number;
  /** ECMA-376 `textRotation`: degrees counter-clockwise, past a quarter turn clockwise, or stacked text. */
  rotate?: number;
}

/** A style as read, with a line for each part that was dropped. */
export interface ReadStyle {
  style: CellStyle | null;
  problems: string[];
}

const oneOf =
  <T extends string>(choices: readonly T[]) =>
  (raw: unknown): T | null =>
    choices.find((choice) => choice === raw) ?? null;

const isBorderLine = oneOf(BORDER_LINES);

const readBoolean = (raw: unknown): boolean | null => (typeof raw === "boolean" ? raw : null);

const isBorderSide = oneOf(BORDER_SIDES);

/** The sides an object gives a readable line; null when it gives none. Other keys and lines are named by `borderProblems`. */
function bySide(raw: Record<string, unknown>): CellBorder | null {
  const border: CellBorder = {};
  BORDER_SIDES.forEach((side) => {
    const line = isBorderLine(raw[side]);
    if (line !== null) border[side] = line;
  });
  return Object.keys(border).length === 0 ? null : border;
}

/** A line for each key of a border object that is no side, and each side whose line cannot be read. */
const borderProblems = (raw: Record<string, unknown>): string[] =>
  Object.entries(raw).flatMap(([key, value]) => {
    if (isBorderSide(key) === null) return [`border "${cutText(key)}" is no side`];
    return isBorderLine(value) === null ? [`border.${key} ${cutJson(value)} cannot be read`] : [];
  });

/** Each side `raw` gives a line, from one line for all four or an object by side; null when unreadable. */
function readBorder(raw: unknown): CellBorder | null {
  const line = isBorderLine(raw);
  if (line !== null) return { top: line, right: line, bottom: line, left: line };
  return isRecord(raw) && Object.keys(raw).length > 0 ? bySide(raw) : null;
}

type ReadParts = { [Key in keyof CellStyle]-?: NonNullable<CellStyle[Key]> | null };

const READERS: { readonly [Key in keyof CellStyle]-?: (raw: unknown) => NonNullable<CellStyle[Key]> | null } = {
  bold: readBoolean,
  italic: readBoolean,
  wrap: readBoolean,
  color: readColour,
  fill: readColour,
  align: oneOf(ALIGNS),
  valign: oneOf(VALIGNS),
  border: readBorder,
  font: readFontName,
  size: readFontSize,
  underline: readUnderline,
  strike: readBoolean,
  indent: readIndent,
  rotate: readRotation,
};

const STYLE_KEYS = Object.keys(READERS);

/** Each part of `raw` read; null where it is absent or unreadable. */
const readParts = (raw: Record<string, unknown>): ReadParts => ({
  bold: READERS.bold(raw["bold"]),
  italic: READERS.italic(raw["italic"]),
  wrap: READERS.wrap(raw["wrap"]),
  color: READERS.color(raw["color"]),
  fill: READERS.fill(raw["fill"]),
  align: READERS.align(raw["align"]),
  valign: READERS.valign(raw["valign"]),
  border: READERS.border(raw["border"]),
  font: READERS.font(raw["font"]),
  size: READERS.size(raw["size"]),
  underline: READERS.underline(raw["underline"]),
  strike: READERS.strike(raw["strike"]),
  indent: READERS.indent(raw["indent"]),
  rotate: READERS.rotate(raw["rotate"]),
});

/** The look parts that were read, without the empty ones. */
const lookParts = ({ bold, italic, wrap, color, fill, align, valign, border }: ReadParts): CellStyle => ({
  ...(bold === null ? {} : { bold }),
  ...(italic === null ? {} : { italic }),
  ...(wrap === null ? {} : { wrap }),
  ...(color === null ? {} : { color }),
  ...(fill === null ? {} : { fill }),
  ...(align === null ? {} : { align }),
  ...(valign === null ? {} : { valign }),
  ...(border === null ? {} : { border }),
});

/** The text-shaping parts that were read, without the empty ones. */
const textParts = ({ font, size, underline, strike, indent, rotate }: ReadParts): CellStyle => ({
  ...(font === null ? {} : { font }),
  ...(size === null ? {} : { size }),
  ...(underline === null ? {} : { underline }),
  ...(strike === null ? {} : { strike }),
  ...(indent === null ? {} : { indent }),
  ...(rotate === null ? {} : { rotate }),
});

/** The parts that were read, without the empty ones. */
const withoutEmpty = (parts: ReadParts): CellStyle => ({ ...lookParts(parts), ...textParts(parts) });

/** A line for each part of `raw` that is no style property or could not be read. */
function problemsOf(raw: Record<string, unknown>, parts: ReadParts): string[] {
  return Object.entries(raw).flatMap(([key, value]) => {
    if (!STYLE_KEYS.includes(key)) return [`"${cutText(key)}" is no style property`];
    if (key === "border" && isRecord(value) && Object.keys(value).length > 0) return borderProblems(value);
    const read = Object.entries(parts).find(([part]) => part === key)?.[1];
    return read === null && value !== undefined ? [`${key} ${cutJson(value)} cannot be read`] : [];
  });
}

/** `raw` read as a cell style: null for none, or when nothing in it can be read. */
export function readCellStyle(raw: unknown): ReadStyle {
  if (raw === undefined || raw === null) return { style: null, problems: [] };
  if (!isRecord(raw)) return { style: null, problems: [`the style ${cutJson(raw)} is not an object`] };
  const parts = readParts(raw);
  const style = withoutEmpty(parts);
  return { style: Object.keys(style).length === 0 ? null : style, problems: problemsOf(raw, parts) };
}
