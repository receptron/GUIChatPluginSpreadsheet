// The colours a cell style names: hex (`#RGB`, `#RRGGBB`) or one of the eight colour names an Excel
// format code takes (`[Red]`), drawn with Excel's own values for them. Pure.

export const COLOUR_NAMES = ["black", "white", "red", "green", "blue", "yellow", "cyan", "magenta"] as const;
export type ColourName = (typeof COLOUR_NAMES)[number];

/** A colour as read: a name, or six lower-case hex digits after `#`. */
export type StyleColour = ColourName | `#${string}`;

const NAMED_HEX: Readonly<Record<ColourName, string>> = {
  black: "#000000",
  white: "#ffffff",
  red: "#ff0000",
  green: "#00ff00",
  blue: "#0000ff",
  yellow: "#ffff00",
  cyan: "#00ffff",
  magenta: "#ff00ff",
};

const SHORT_HEX = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i;
const LONG_HEX = /^#[0-9a-f]{6}$/i;

export const isColourName = (text: string): text is ColourName => COLOUR_NAMES.some((name) => name === text);

const isHexColour = (text: string): text is `#${string}` => LONG_HEX.test(text);

/** `text` as six lower-case hex digits after `#`, or null when it is no hex colour. */
function longHex(text: string): `#${string}` | null {
  const short = SHORT_HEX.exec(text);
  const long = short ? `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}` : text;
  const lower = long.toLowerCase();
  return isHexColour(lower) ? lower : null;
}

/** The colour `raw` names, or null when it names none. */
export function readColour(raw: unknown): StyleColour | null {
  if (typeof raw !== "string") return null;
  const text = raw.trim();
  const lower = text.toLowerCase();
  return isColourName(lower) ? lower : longHex(text);
}

/** `colour` as `#rrggbb`. */
export const colourHex = (colour: StyleColour): string => (isColourName(colour) ? NAMED_HEX[colour] : colour);

// Excel's default palette, which a format code's `[Color1]`…`[Color56]` index (palette entries 8 to 63).
const FORMAT_PALETTE = [
  "black",
  "white",
  "red",
  "green",
  "blue",
  "yellow",
  "magenta",
  "cyan",
  "#800000",
  "#008000",
  "#000080",
  "#808000",
  "#800080",
  "#008080",
  "#c0c0c0",
  "#808080",
  "#9999ff",
  "#993366",
  "#ffffcc",
  "#ccffff",
  "#660066",
  "#ff8080",
  "#0066cc",
  "#ccccff",
  "#000080",
  "#ff00ff",
  "#ffff00",
  "#00ffff",
  "#800080",
  "#800000",
  "#008080",
  "#0000ff",
  "#00ccff",
  "#ccffff",
  "#ccffcc",
  "#ffff99",
  "#99ccff",
  "#ff99cc",
  "#cc99ff",
  "#ffcc99",
  "#3366ff",
  "#33cccc",
  "#99cc00",
  "#ffcc00",
  "#ff9900",
  "#ff6600",
  "#666699",
  "#969696",
  "#003366",
  "#339966",
  "#003300",
  "#333300",
  "#993300",
  "#993366",
  "#333399",
  "#333333",
] as const satisfies readonly StyleColour[];

const PALETTE_ENTRY = /^color(\d+)$/;

/** The colour a format code's colour bracket names, as the engine names it (`red`, `color12`); null for another name. */
export function formatCodeColour(name: string): StyleColour | null {
  if (isColourName(name)) return name;
  const entry = PALETTE_ENTRY.exec(name);
  return entry ? (FORMAT_PALETTE[Number(entry[1]) - 1] ?? null) : null;
}
