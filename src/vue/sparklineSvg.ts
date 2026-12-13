// A SPARKLINE chart as the SVG drawn in its cell. The picture is stretched to the cell
// (preserveAspectRatio="none") over a fixed drawing box. Default colours are classes the card's
// light and dark themes colour (style.css). A colour from the options is already a hex code or a
// colour name (sparklineColor.ts) and is escaped again here, so no option text becomes markup.

import type { SparklineChart, SparklineColorKey, SparklineOptions } from "agentcalc/internal/functions/sparklineChart";
import { escapeHtml } from "./htmlText";

export const SPARKLINE_WIDTH = 100;
export const SPARKLINE_HEIGHT = 20;
const PADDING = 1;
const DEFAULT_LINE_WIDTH = 1;
// A line no thicker than the cell is tall, whatever linewidth asks for.
const MAX_LINE_WIDTH = SPARKLINE_HEIGHT / 2;
// The share of a column's slot its bar fills; the rest is the gap between bars.
const COLUMN_FILL = 0.8;
const DECIMALS = 2;

/** A number as an SVG attribute writes it. */
const coordinate = (value: number): string => String(Number(value.toFixed(DECIMALS)));

// A point beyond ymin / ymax is drawn past the edge, which the cell clips; how far past is held to
// this, so an extreme scale still gives finite coordinates.
const FARTHEST_BELOW = -1;
const FARTHEST_ABOVE = 2;

/** Where `value` falls between `low` and `high`, 0 at `low` and 1 at `high`; the middle when they are the same. */
function fractionOf(value: number, low: number, high: number): number {
  // Halved first, so the span of two values near ±1e308 does not overflow to Infinity.
  const fraction = (value / 2 - low / 2) / (high / 2 - low / 2);
  return Number.isNaN(fraction) || high === low ? 1 / 2 : Math.min(Math.max(fraction, FARTHEST_BELOW), FARTHEST_ABOVE);
}

/** The y of `value` on a scale from `low` (the bottom) to `high` (the top). */
const yOf = (value: number, low: number, high: number): number => SPARKLINE_HEIGHT - PADDING - fractionOf(value, low, high) * (SPARKLINE_HEIGHT - 2 * PADDING);

/** A shape's colour: the option's, as a style, or the theme's, as a class. */
function paint(color: string | undefined, property: "stroke" | "fill", themeClass: string): string {
  return color === undefined ? `class="${themeClass}"` : `style="${property}:${escapeHtml(color)}"`;
}

// Folded rather than spread: `Math.min(...values)` overflows the stack on a long range.
const lowest = (values: readonly number[]): number => values.reduce((low, value) => Math.min(low, value), Infinity);
const highest = (values: readonly number[]): number => values.reduce((high, value) => Math.max(high, value), -Infinity);

const mirrored = (x: number, width: number, rtl: boolean): number => (rtl ? SPARKLINE_WIDTH - x - width : x);

function lineShape(values: readonly number[], options: SparklineOptions): string {
  if (values.length === 0) return "";
  const { xmin = 1, xmax = values.length, ymin = lowest(values), ymax = highest(values) } = options.numbers;
  const asked = options.numbers.linewidth;
  const width = asked !== undefined && asked > 0 ? Math.min(asked, MAX_LINE_WIDTH) : DEFAULT_LINE_WIDTH;
  const points = values.map((value, index) => {
    const x = PADDING + fractionOf(index + 1, xmin, xmax) * (SPARKLINE_WIDTH - 2 * PADDING);
    return `${coordinate(mirrored(x, 0, options.rtl))},${coordinate(yOf(value, ymin, ymax))}`;
  });
  const drawn = points.length === 1 ? [points[0], points[0]] : points;
  const look = `fill="none" stroke-width="${coordinate(width)}" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"`;
  return `<polyline points="${drawn.join(" ")}" ${look} ${paint(options.colors.color, "stroke", "ss-spark-line")}/>`;
}

/** The colour options a column may take, by priority: first or last, then highest or lowest, then negative. */
function columnColorKeys(value: number, index: number, values: readonly number[], low: number, high: number): SparklineColorKey[] {
  const keys: SparklineColorKey[] = [];
  if (index === 0) keys.push("firstcolor");
  if (index === values.length - 1) keys.push("lastcolor");
  if (value === high) keys.push("highcolor");
  if (value === low) keys.push("lowcolor");
  if (value < 0) keys.push("negcolor");
  return keys;
}

/** Each column's paint: the first colour option given among those it may take, else `color`. */
function columnPaints(values: readonly number[], options: SparklineOptions): string[] {
  const [low, high] = [lowest(values), highest(values)];
  return values.map((value, index) => {
    const key = columnColorKeys(value, index, values, low, high).find((each) => options.colors[each] !== undefined);
    return paint(key === undefined ? options.colors.color : options.colors[key], "fill", "ss-spark-column");
  });
}

function rect(x: number, y: number, width: number, height: number, look: string): string {
  return `<rect x="${coordinate(x)}" y="${coordinate(y)}" width="${coordinate(width)}" height="${coordinate(height)}" ${look}/>`;
}

function axisLine(y: number, options: SparklineOptions): string {
  if (!options.axis) return "";
  const look = `stroke-width="1" vector-effect="non-scaling-stroke" ${paint(options.colors.axiscolor, "stroke", "ss-spark-axis")}`;
  return `<line x1="0" y1="${coordinate(y)}" x2="${SPARKLINE_WIDTH}" y2="${coordinate(y)}" ${look}/>`;
}

/** Columns from a baseline: each bar's top and bottom y for its value. */
function columnsShape(values: readonly number[], options: SparklineOptions, span: (value: number) => [number, number], baseline: number): string {
  const slot = SPARKLINE_WIDTH / values.length;
  const paints = columnPaints(values, options);
  const bars = values.map((value, index) => {
    const [top, bottom] = span(value);
    if (bottom <= top) return "";
    const x = mirrored(index * slot + (slot * (1 - COLUMN_FILL)) / 2, slot * COLUMN_FILL, options.rtl);
    return rect(x, top, slot * COLUMN_FILL, bottom - top, paints[index] ?? "");
  });
  return bars.join("") + axisLine(baseline, options);
}

function columnShape(values: readonly number[], options: SparklineOptions): string {
  if (values.length === 0) return "";
  const { ymin = Math.min(0, lowest(values)), ymax = Math.max(0, highest(values)) } = options.numbers;
  const clamp = (value: number): number => Math.min(Math.max(value, Math.min(ymin, ymax)), Math.max(ymin, ymax));
  const zero = yOf(clamp(0), ymin, ymax);
  const span = (value: number): [number, number] => {
    const y = yOf(clamp(value), ymin, ymax);
    return [Math.min(y, zero), Math.max(y, zero)];
  };
  return columnsShape(values, options, span, zero);
}

function winlossShape(values: readonly number[], options: SparklineOptions): string {
  if (values.length === 0) return "";
  const middle = SPARKLINE_HEIGHT / 2;
  const span = (value: number): [number, number] => (value > 0 ? [PADDING, middle] : value < 0 ? [middle, SPARKLINE_HEIGHT - PADDING] : [middle, middle]);
  return columnsShape(values, options, span, middle);
}

/** Where a running sum falls across the cell, held to the cell: a sum past `total` stops at its edge. */
const acrossCell = (sum: number, total: number): number => {
  const x = (sum / total) * SPARKLINE_WIDTH;
  return Number.isNaN(x) ? SPARKLINE_WIDTH : Math.min(x, SPARKLINE_WIDTH);
};

function barShape(values: readonly number[], options: SparklineOptions): string {
  // Measured in units of max, or else of the longest segment, so neither a running sum of values
  // near 1e308 nor a ratio to a tiny max leaves the finite numbers.
  const { max } = options.numbers;
  const unit = max ?? (Math.max(highest(values), 0) || 1);
  if (!(unit > 0)) return "";
  const ends = values.reduce<number[]>((sums, value) => {
    sums.push((sums.at(-1) ?? 0) + Math.max(value, 0) / unit);
    return sums;
  }, []);
  const total = max === undefined ? (ends.at(-1) ?? 0) : 1;
  if (!(total > 0)) return "";
  return ends
    .map((end, index) => {
      const [left, right] = [acrossCell(ends[index - 1] ?? 0, total), acrossCell(end, total)];
      const look = index % 2 === 0 ? paint(options.colors.color1, "fill", "ss-spark-bar1") : paint(options.colors.color2, "fill", "ss-spark-bar2");
      return right > left ? rect(mirrored(left, right - left, options.rtl), 0, right - left, SPARKLINE_HEIGHT, look) : "";
    })
    .join("");
}

const SHAPES: Readonly<Record<SparklineOptions["chartType"], (values: readonly number[], options: SparklineOptions) => string>> = {
  line: lineShape,
  column: columnShape,
  winloss: winlossShape,
  bar: barShape,
};

/** The SVG of `chart`, sized to fill its cell. */
export function sparklineSvg({ options: given, values }: SparklineChart): string {
  const finite = values.filter((value) => Number.isFinite(value));
  const numbers = Object.fromEntries(Object.entries(given.numbers).filter(([, value]) => Number.isFinite(value)));
  const options = { ...given, numbers };
  const box = `0 0 ${SPARKLINE_WIDTH} ${SPARKLINE_HEIGHT}`;
  const shape = SHAPES[options.chartType](finite, options);
  return `<svg class="ss-sparkline" viewBox="${box}" preserveAspectRatio="none" role="img" aria-label="${options.chartType} sparkline">${shape}</svg>`;
}
