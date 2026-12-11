// An icon set's icon (core/iconSets.ts) drawn as a small SVG on a 16-unit square, and the inline CSS
// that puts it at the left of a cell as Excel does, the value right of it or hidden. Pure.

import type { Icon, IconColour } from "../core/iconSets";

const COLOURS: Readonly<Record<IconColour, string>> = {
  red: "#e0352b",
  yellow: "#f5b400",
  green: "#2e9e47",
  gray: "#7f7f7f",
  black: "#262626",
  pink: "#f2a3a3",
};
const RIM = "#404040";
const EMPTY = "#d0d0d0";
const SIZE = 16;
const CENTRE = SIZE / 2;
const RADIUS = 6.5;
const BARS = 4;
const BAR_WIDTH = 2.5;
const BAR_GAP = 3.5;
const BAR_STEP = 3;
const QUARTER_TURN = 90;
const QUARTERS = 4;
const FULL_TURN = 360;
/** Arc ends are written to two decimals. */
const HUNDREDTHS = 100;

/** An arrow pointing right, turned by `angle` degrees counter-clockwise. */
const arrowSvg = (angle: number, fill: string): string =>
  `<path transform="rotate(${-angle} ${CENTRE} ${CENTRE})" fill="${fill}" d="M2 6.5h6.5V3L14 8l-5.5 5V9.5H2z"/>`;

const SYMBOL_PATHS: Readonly<Record<"check" | "exclamation" | "cross", string>> = {
  check: "M4.5 8.5l2.5 2.5 5-5.5",
  exclamation: "M8 4v5M8 11.5v.5",
  cross: "M5 5l6 6M11 5l-6 6",
};

/** A check, exclamation mark or cross, in its colour, or white on a disc of its colour. */
function symbolSvg(shape: "check" | "exclamation" | "cross", fill: string, circled: boolean): string {
  const stroke = circled ? "#ffffff" : fill;
  const disc = circled ? `<circle cx="${CENTRE}" cy="${CENTRE}" r="${RADIUS + 1}" fill="${fill}"/>` : "";
  return `${disc}<path d="${SYMBOL_PATHS[shape]}" fill="none" stroke="${stroke}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`;
}

/** Four rising signal bars, the first `filled` of them dark. */
const barsSvg = (filled: number): string =>
  Array.from({ length: BARS }, (_, index) => {
    const height = BAR_STEP * (index + 1);
    const fill = index < filled ? COLOURS.black : EMPTY;
    return `<rect x="${1 + index * BAR_GAP}" y="${SIZE - 1 - height}" width="${BAR_WIDTH}" height="${height}" fill="${fill}"/>`;
  }).join("");

/** A ring filled clockwise from the top by `filled` quarters. */
function quartersSvg(filled: number): string {
  const ring = `<circle cx="${CENTRE}" cy="${CENTRE}" r="${RADIUS}" fill="#ffffff" stroke="${COLOURS.black}"/>`;
  if (filled <= 0) return ring;
  if (filled >= QUARTERS) return `<circle cx="${CENTRE}" cy="${CENTRE}" r="${RADIUS}" fill="${COLOURS.black}"/>`;
  const radians = ((filled * QUARTER_TURN - QUARTER_TURN) * Math.PI * 2) / FULL_TURN;
  const [x, y] = [CENTRE + RADIUS * Math.cos(radians), CENTRE + RADIUS * Math.sin(radians)].map((value) => Math.round(value * HUNDREDTHS) / HUNDREDTHS);
  const large = filled > 2 ? 1 : 0;
  return `${ring}<path fill="${COLOURS.black}" d="M${CENTRE} ${CENTRE}V${CENTRE - RADIUS}A${RADIUS} ${RADIUS} 0 ${large} 1 ${x} ${y}z"/>`;
}

/** A shape drawn in one colour: lights, signs and flags. */
function plainSvg(shape: "circle" | "rimmedCircle" | "triangle" | "diamond" | "flag", fill: string): string {
  if (shape === "triangle") return `<path fill="${fill}" d="M8 1.5l7 12.5H1z"/>`;
  if (shape === "diamond") return `<path fill="${fill}" d="M8 1l7 7-7 7-7-7z"/>`;
  if (shape === "flag") return `<path fill="${COLOURS.black}" d="M3 1.5h1.3V15H3z"/><path fill="${fill}" d="M4.3 2h9l-2.5 3.5 2.5 3.5h-9z"/>`;
  const rim = shape === "rimmedCircle" ? ` stroke="${RIM}" stroke-width="1.5"` : "";
  return `<circle cx="${CENTRE}" cy="${CENTRE}" r="${RADIUS}" fill="${fill}"${rim}/>`;
}

/** The icon's SVG shapes. */
function shapesOf(icon: Icon): string {
  if (icon.shape === "bars") return barsSvg(icon.filled);
  if (icon.shape === "quarters") return quartersSvg(icon.filled);
  if (icon.shape === "arrow") return arrowSvg(icon.angle, COLOURS[icon.colour]);
  if (icon.shape === "check" || icon.shape === "exclamation" || icon.shape === "cross") return symbolSvg(icon.shape, COLOURS[icon.colour], icon.circled);
  return plainSvg(icon.shape, COLOURS[icon.colour]);
}

/** The icon as a whole SVG document. */
export const iconSvg = (icon: Icon): string => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIZE} ${SIZE}">${shapesOf(icon)}</svg>`;

/** The characters encodeURIComponent leaves that would end a quoted url() or a style attribute early. */
const URL_UNSAFE: Readonly<Record<string, string>> = { "'": "%27", "(": "%28", ")": "%29" };

/** The icon as a CSS url(), percent-encoded so it holds no quote or bracket and sits inside a style attribute. */
export const iconUrl = (icon: Icon): string =>
  `url('data:image/svg+xml,${encodeURIComponent(iconSvg(icon)).replace(/['()]/g, (unsafe) => URL_UNSAFE[unsafe] ?? unsafe)}')`;
