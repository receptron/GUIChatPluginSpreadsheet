// Excel's conditional-format icon sets: each set's icons from the lowest band to the highest, the
// thresholds Excel gives a new rule, and which icon a number takes. Excel tests the thresholds from
// the highest down and shows the icon of the first one the value reaches (">=", or ">" when a
// threshold is not inclusive); below every threshold it shows the lowest icon. Pure.

export type IconColour = "red" | "yellow" | "green" | "gray" | "black" | "pink";
/** Arrows point by their angle: 90 up, 45 up-right, 0 right, −45 down-right, −90 down. */
export type Icon =
  | { shape: "arrow"; angle: number; colour: IconColour }
  | { shape: "circle" | "rimmedCircle" | "triangle" | "diamond" | "flag"; colour: IconColour }
  | { shape: "check" | "exclamation" | "cross"; colour: IconColour; circled: boolean }
  | { shape: "bars"; filled: number }
  | { shape: "quarters"; filled: number };

const UP = 90;
const UP_RIGHT = 45;
const RIGHT = 0;
const DOWN_RIGHT = -45;
const DOWN = -90;

const arrows = (angles: readonly number[], colours: readonly IconColour[]): Icon[] =>
  angles.map((angle, index) => ({ shape: "arrow", angle, colour: colours[index] ?? "gray" }));
const circles = (colours: readonly IconColour[], shape: "circle" | "rimmedCircle" = "circle"): Icon[] => colours.map((colour) => ({ shape, colour }));
const symbols = (circled: boolean): Icon[] => [
  { shape: "cross", colour: "red", circled },
  { shape: "exclamation", colour: "yellow", circled },
  { shape: "check", colour: "green", circled },
];
const counted = (shape: "bars" | "quarters", from: number, count: number): Icon[] =>
  Array.from({ length: count }, (_, index) => ({ shape, filled: from + index }));
const grays = (count: number): IconColour[] => Array.from({ length: count }, () => "gray");

const THREE_ANGLES = [DOWN, RIGHT, UP];
const FOUR_ANGLES = [DOWN, DOWN_RIGHT, UP_RIGHT, UP];
const FIVE_ANGLES = [DOWN, DOWN_RIGHT, RIGHT, UP_RIGHT, UP];
const LOW_TO_HIGH: IconColour[] = ["red", "yellow", "green"];

/** Every icon set Excel offers by name, its icons from the lowest band to the highest. */
export const ICON_SETS = {
  "3Arrows": arrows(THREE_ANGLES, LOW_TO_HIGH),
  "3ArrowsGray": arrows(THREE_ANGLES, grays(3)),
  "3Flags": LOW_TO_HIGH.map((colour): Icon => ({ shape: "flag", colour })),
  "3TrafficLights1": circles(LOW_TO_HIGH),
  "3TrafficLights2": circles(LOW_TO_HIGH, "rimmedCircle"),
  "3Signs": [
    { shape: "diamond", colour: "red" },
    { shape: "triangle", colour: "yellow" },
    { shape: "circle", colour: "green" },
  ],
  "3Symbols": symbols(true),
  "3Symbols2": symbols(false),
  "4Arrows": arrows(FOUR_ANGLES, ["red", "yellow", "yellow", "green"]),
  "4ArrowsGray": arrows(FOUR_ANGLES, grays(4)),
  "4RedToBlack": circles(["black", "gray", "pink", "red"]),
  "4Rating": counted("bars", 1, 4),
  "4TrafficLights": circles(["black", "red", "yellow", "green"]),
  "5Arrows": arrows(FIVE_ANGLES, ["red", "yellow", "yellow", "yellow", "green"]),
  "5ArrowsGray": arrows(FIVE_ANGLES, grays(5)),
  "5Rating": counted("bars", 0, 5),
  "5Quarters": counted("quarters", 0, 5),
} as const satisfies Record<string, readonly Icon[]>;

export type IconSetName = keyof typeof ICON_SETS;
export const ICON_SET_NAMES = Object.keys(ICON_SETS).filter((name): name is IconSetName => name in ICON_SETS);

/** A threshold of an icon set: a number, a percent of the way from the lowest to the highest number, or a percentile; inclusive (">=") unless gte is false. */
export interface IconStop {
  type: "number" | "percent" | "percentile";
  value: number;
  gte: boolean;
}

const PERCENT = 100;

/** Excel's thresholds for a new rule of `count` icons: equal percent bands (33 and 67 for three icons). */
export const defaultIconStops = (count: number): IconStop[] =>
  Array.from({ length: count - 1 }, (_, index) => ({ type: "percent", value: Math.round(((index + 1) * PERCENT) / count), gte: true }));

/** The band `value` falls in, 0 for the lowest: the highest threshold it reaches, tested from the top down as Excel tests them. */
export function iconBand(value: number, points: readonly number[], stops: readonly IconStop[]): number {
  const reached = points.map((point, index) => (stops[index]?.gte === false ? value > point : value >= point));
  return reached.lastIndexOf(true) + 1;
}

/** The icon shown for band `band` of `set`, the order turned over when `reverse` is set. */
export function iconOf(set: IconSetName, band: number, reverse: boolean): Icon | undefined {
  const icons: readonly Icon[] = ICON_SETS[set];
  return icons[reverse ? icons.length - 1 - band : band];
}
