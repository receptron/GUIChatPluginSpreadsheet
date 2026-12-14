// A cell's style, the colour its number format draws its value in, and a conditional format's data bar,
// as the inline CSS the card puts on the cell. A format colour wins over the style's text colour, as in Excel. On the card's own
// background a named text colour follows the theme (style.css), so black text stays readable in dark
// mode; on a fill every colour is drawn as written, and a fill without a text colour gets black or
// white text, whichever reads on it. Pure.

import { BORDER_SIDES, type BorderLine, type CellBorder, type CellStyle } from "../core/cellStyle";
import { colourHex, isColourName, type StyleColour } from "../core/styleColour";
import type { RuleLook } from "../core/conditionalLooks";
import { iconUrl } from "./iconSvg";
import { BORDER_WIDTH_PX, borderEdgeDeclarations, keptEdgeDeclarations } from "./rowBound";
import { strikesInside } from "./struckCells";
import { rotationDeclarations } from "./turnedCells";

type DataBar = NonNullable<RuleLook["bar"]>;
type CellIcon = NonNullable<RuleLook["icon"]>;

const borderCss = (line: BorderLine): string => `${BORDER_WIDTH_PX[line]}px ${line === "double" ? "double" : "solid"}`;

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

/** The cell's border lines, and what its top and bottom take when it sets either, which a stored row's height bounds (rowBound.ts). */
const borderDeclarations = (border: CellBorder = {}): string[] => [
  ...BORDER_SIDES.flatMap((side) => {
    const line = border[side];
    return line === undefined ? [] : [`border-${side}:${borderCss(line)} var(--ss-text)`];
  }),
  ...borderEdgeDeclarations(border),
];

// The faces the card's own text falls back to (Tailwind's sans stack): a face the browser lacks draws in one of them.
const CARD_FACES = "ui-sans-serif,system-ui,sans-serif";
// The card's cell padding (viewClasses.ts, px-3), which an indent adds to.
const CELL_PADDING = "0.75rem";
// An icon's room at the cell's left, which the value starts after and a left indent adds to.
const ICON_ROOM = "19px";
// The line a sized text takes: about CSS's normal line for its size, kept within a stored row's room (rowFit.ts).
const SIZED_LINE = "min(1.2em,var(--ss-row-room,1.2em))";
// Excel's indent level: the width of one character of the cell's font.
const INDENT_PER_LEVEL = "1ch";

/** Whether a style draws an underline. */
const drawsUnderline = (style: CellStyle): boolean => style.underline === "single" || style.underline === "double";

const underlineDeclarations = (style: CellStyle): string[] => {
  const lines = [...(drawsUnderline(style) ? ["underline"] : []), ...(style.strike && !strikesInside(style) ? ["line-through"] : [])];
  if (lines.length === 0) return [];
  return [`text-decoration-line:${lines.join(" ")}`, ...(style.underline === "double" ? ["text-decoration-style:double"] : [])];
};

/** An indent as padding on the side the text starts from: the right for right-aligned text, else the left past `leftInset`. */
function indentDeclarations({ indent, align }: CellStyle, leftInset: string): string[] {
  if (!indent) return [];
  const [side, inset] = align === "right" ? ["right", CELL_PADDING] : ["left", leftInset];
  // Without an alignment of its own a number would stand at the right, away from its indent; Excel's indent left-aligns.
  const startSide = align === undefined ? ["text-align:left"] : [];
  return [...startSide, `padding-${side}:calc(${inset} + ${indent} * ${INDENT_PER_LEVEL})`];
}

/** The declarations for the text's face and size. */
const faceDeclarations = (style: CellStyle): string[] => [
  ...(style.font ? [`font-family:'${style.font}',${CARD_FACES}`] : []),
  // The card's rows set a fixed line height, which a larger size would overrun.
  ...(style.size ? [`font-size:${style.size}pt`, `line-height:${SIZED_LINE}`] : []),
];

/** The declarations for bold and italic, each on or off. */
const markDeclarations = (style: CellStyle): string[] => [
  ...(style.bold ? ["font-weight:700"] : style.bold === false ? ["font-weight:400"] : []),
  ...(style.italic ? ["font-style:italic"] : style.italic === false ? ["font-style:normal"] : []),
];

/** The declarations for the text's face, size, lines, indent and rotation; the text starts `leftInset` from the left. */
const textDeclarations = (style: CellStyle, leftInset: string): string[] => [
  ...faceDeclarations(style),
  ...underlineDeclarations(style),
  ...indentDeclarations(style, leftInset),
  ...rotationDeclarations(style.rotate),
];

/** The declarations for everything but colour; the text starts `leftInset` from the left. */
const shapeDeclarations = (style: CellStyle, leftInset: string): string[] => [
  ...markDeclarations(style),
  ...(style.align ? [`text-align:${style.align}`] : []),
  ...(style.valign ? [`vertical-align:${style.valign}`] : []),
  ...keptEdgeDeclarations(style.valign, style.rotate),
  // Excel wraps justified text onto as many lines as it takes.
  ...(style.wrap || style.align === "justify" ? ["white-space:normal", "overflow-wrap:anywhere"] : []),
  ...borderDeclarations(style.border),
  ...textDeclarations(style, leftInset),
];

// A data bar is drawn see-through, so the value stays readable over it in either theme.
const BAR_START_ALPHA = "cc";
const BAR_END_ALPHA = "4d";
const PERCENT = 100;

/** A data bar filling `share` (0 to 1) of the cell from the left, fading as Excel's gradient bar does. */
export function dataBarCss(bar: DataBar): string {
  const hex = colourHex(bar.color);
  const end = `${Math.round(bar.share * PERCENT * PERCENT) / PERCENT}%`;
  return `background-image:linear-gradient(to right,${hex}${BAR_START_ALPHA} 0%,${hex}${BAR_END_ALPHA} ${end},transparent ${end})`;
}

// An icon sits at the cell's left, as Excel draws it, and the value moves right of it.
const ICON_INSET = "2px";
const ICON_SIZE = "14px";

/** An icon set's icon at the left of the cell, over a data bar when the cell has one too; its value hidden when showValue is off. */
function iconCss({ icon, showValue }: CellIcon, bar?: DataBar): string[] {
  const barLayer = bar === undefined || bar.share <= 0 ? [] : [dataBarCss(bar).replace("background-image:", "")];
  return [
    `background-image:${[iconUrl(icon), ...barLayer].join(",")}`,
    `background-repeat:no-repeat`,
    `background-position:${[`${ICON_INSET} center`, ...barLayer.map(() => "0 0")].join(",")}`,
    `background-size:${[`${ICON_SIZE} ${ICON_SIZE}`, ...barLayer.map(() => "100% 100%")].join(",")}`,
    `padding-left:${ICON_ROOM}`,
    ...(showValue ? [] : ["color:transparent"]),
  ];
}

/** The data bar's and icon's declarations. */
function drawingDeclarations(bar?: DataBar, icon?: CellIcon): string[] {
  if (icon !== undefined) return iconCss(icon, bar);
  return bar === undefined || bar.share <= 0 ? [] : [dataBarCss(bar)];
}

/** The inline CSS for a cell: "" when it has neither a style, a format colour, a data bar nor an icon. */
export function cellStyleCss(style: CellStyle | null, formatColour: StyleColour | null, bar?: DataBar, icon?: CellIcon): string {
  const shown = style ?? {};
  const colour = icon?.showValue === false ? null : textColour(shown, formatColour);
  const declarations = [
    ...(shown.fill === undefined ? [] : [`background-color:${colourHex(shown.fill)}`]),
    ...(colour === null ? [] : [`color:${colour}`]),
    ...drawingDeclarations(bar, icon),
    ...shapeDeclarations(shown, icon === undefined ? CELL_PADDING : ICON_ROOM),
  ];
  return declarations.join(";");
}

/** The inline CSS for a run of a cell's rich text: the font parts it sets over the cell's `style`, and the lines the
 *  two draw together, since a line the cell drew would run under every run. */
export function runCss(run: CellStyle, style: CellStyle | null): string {
  const cell = style ?? {};
  const colour = run.color === undefined ? [] : [`color:${textColourCss(run.color, cell.fill !== undefined)}`];
  return [...colour, ...markDeclarations(run), ...faceDeclarations(run), ...underlineDeclarations({ ...cell, ...run })].join(";");
}
