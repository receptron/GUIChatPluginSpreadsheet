// A cell's style, and the colour its number format draws its value in, as the inline CSS the card
// puts on the cell. A format colour wins over the style's text colour, as in Excel. On the card's own
// background a named text colour follows the theme (style.css), so black text stays readable in dark
// mode; on a fill every colour is drawn as written, and a fill without a text colour gets black or
// white text, whichever reads on it. Pure.

import { BORDER_SIDES, type BorderLine, type CellBorder, type CellStyle } from "../core/cellStyle";
import { colourHex, isColourName, type StyleColour } from "../core/styleColour";

const BORDER_CSS: Readonly<Record<BorderLine, string>> = {
  thin: "1px solid",
  medium: "2px solid",
  thick: "3px solid",
  double: "3px double",
};

const DARK_TEXT = "#000000";
const LIGHT_TEXT = "#ffffff";
// Relative luminance (WCAG) above which black text reads better than white.
const LIGHT_FILL_LUMINANCE = 0.179;
const HEX_CHANNEL = 16;
const CHANNEL_MAX = 255;
const LUMINANCE_WEIGHTS = [0.2126, 0.7152, 0.0722] as const;

// The sRGB transfer function's constants, as WCAG gives them.
const SRGB_LINEAR_LIMIT = 0.04045;
const SRGB_LINEAR_SLOPE = 12.92;
const SRGB_OFFSET = 0.055;
const SRGB_GAMMA = 2.4;

/** WCAG's linear value of one sRGB channel, 0 to 1. */
const linearChannel = (channel: number): number => {
  const value = channel / CHANNEL_MAX;
  return value <= SRGB_LINEAR_LIMIT ? value / SRGB_LINEAR_SLOPE : ((value + SRGB_OFFSET) / (1 + SRGB_OFFSET)) ** SRGB_GAMMA;
};

/** WCAG relative luminance of a `#rrggbb` colour. */
export function luminanceOf(hex: string): number {
  const channels = [1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), HEX_CHANNEL));
  return channels.reduce((sum, channel, index) => sum + linearChannel(channel) * (LUMINANCE_WEIGHTS[index] ?? 0), 0);
}

/** The text colour that reads on `fill`. */
export const textOnFill = (fill: StyleColour): string => (luminanceOf(colourHex(fill)) > LIGHT_FILL_LUMINANCE ? DARK_TEXT : LIGHT_TEXT);

/** A text colour as CSS: a named one on the card's background through its theme variable. */
const textColourCss = (colour: StyleColour, onFill: boolean): string => (!onFill && isColourName(colour) ? `var(--ss-colour-${colour})` : colourHex(colour));

function textColour(style: CellStyle, formatColour: StyleColour | null): string | null {
  const colour = formatColour ?? style.color;
  if (colour !== undefined) return textColourCss(colour, style.fill !== undefined);
  return style.fill === undefined ? null : textOnFill(style.fill);
}

const borderDeclarations = (border: CellBorder = {}): string[] =>
  BORDER_SIDES.flatMap((side) => {
    const line = border[side];
    return line === undefined ? [] : [`border-${side}:${BORDER_CSS[line]} var(--ss-text)`];
  });

/** The declarations for everything but colour. */
const shapeDeclarations = (style: CellStyle): string[] => [
  ...(style.bold ? ["font-weight:700"] : style.bold === false ? ["font-weight:400"] : []),
  ...(style.italic ? ["font-style:italic"] : []),
  ...(style.align ? [`text-align:${style.align}`] : []),
  ...(style.valign ? [`vertical-align:${style.valign}`] : []),
  ...(style.wrap ? ["white-space:normal", "overflow-wrap:anywhere"] : []),
  ...borderDeclarations(style.border),
];

/** The inline CSS for a cell: "" when it has neither a style nor a format colour. */
export function cellStyleCss(style: CellStyle | null, formatColour: StyleColour | null): string {
  const shown = style ?? {};
  const colour = textColour(shown, formatColour);
  const declarations = [
    ...(shown.fill === undefined ? [] : [`background-color:${colourHex(shown.fill)}`]),
    ...(colour === null ? [] : [`color:${colour}`]),
    ...shapeDeclarations(shown),
  ];
  return declarations.join(";");
}
