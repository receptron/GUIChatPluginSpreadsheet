// The conditional-format rules decided over their whole range, as Excel documents them: top and bottom
// N (ties with the Nth value included, a percentage of the count rounded down but at least one), above
// and below the average, duplicates and unique values (text compared without case), and the
// thresholds of a colour scale or data bar (lowest, highest, a number, a percent of the way from
// lowest to highest, or a percentile as PERCENTILE.INC). Only numbers count for the numeric rules;
// text, TRUE/FALSE, blanks and errors are skipped. Pure.

import { percentileInclusive } from "agentcalc/internal/functions/analysis-math";
import { colourHex, type StyleColour } from "./styleColour";
import type { Threshold } from "./conditionalFormat";

const PERCENT = 100;
const HEX_BASE = 16;
const CHANNEL_DIGITS = 2;

export const isRuleNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

/** The numbers among `values`. */
export const numbersOf = (values: readonly unknown[]): number[] => values.filter(isRuleNumber);

/** The value a top (`largest`) or bottom rule's last chosen value must reach; null when nothing qualifies. */
export function rankCutoff(numbers: readonly number[], rank: number, percent: boolean, largest: boolean): number | null {
  if (numbers.length === 0) return null;
  const count = percent ? Math.max(1, Math.floor((numbers.length * rank) / PERCENT)) : Math.min(rank, numbers.length);
  const ordered = numbers.toSorted((a, b) => (largest ? b - a : a - b));
  return ordered[count - 1] ?? null;
}

/** Whether `value` is chosen by a top or bottom rule with `cutoff`. */
export const isRanked = (value: unknown, cutoff: number | null, largest: boolean): boolean =>
  isRuleNumber(value) && cutoff !== null && (largest ? value >= cutoff : value <= cutoff);

/** The mean of `numbers`, or null for none. */
export const meanOf = (numbers: readonly number[]): number | null =>
  numbers.length === 0 ? null : numbers.reduce((sum, value) => sum + value, 0) / numbers.length;

/** The key two cells share when Excel's duplicate rule calls them equal; null for a cell it skips. */
export function duplicateKey(value: unknown): string | null {
  if (isRuleNumber(value)) return `n:${value}`;
  if (typeof value === "boolean") return `b:${value}`;
  return typeof value === "string" && value !== "" ? `s:${value.toLowerCase()}` : null;
}

/** How many cells of `values` share each key. */
export function keyCounts(values: readonly unknown[]): ReadonlyMap<string, number> {
  const counts = new Map<string, number>();
  values.forEach((value) => {
    const key = duplicateKey(value);
    if (key !== null) counts.set(key, (counts.get(key) ?? 0) + 1);
  });
  return counts;
}

/** The number a threshold stands for over `numbers` (which must not be empty). */
export function thresholdValue(threshold: Threshold, numbers: readonly number[]): number {
  const lowest = numbers.reduce((low, each) => Math.min(low, each), Number.POSITIVE_INFINITY);
  const highest = numbers.reduce((high, each) => Math.max(high, each), Number.NEGATIVE_INFINITY);
  const value = threshold.value ?? 0;
  if (threshold.type === "min") return lowest;
  if (threshold.type === "max") return highest;
  if (threshold.type === "number") return value;
  if (threshold.type === "percent") return lowest + ((highest - lowest) * value) / PERCENT;
  const percentile = percentileInclusive([...numbers], value / PERCENT);
  return typeof percentile === "number" ? percentile : lowest;
}

const channels = (colour: StyleColour): number[] => [1, 3, 5].map((start) => Number.parseInt(colourHex(colour).slice(start, start + CHANNEL_DIGITS), HEX_BASE));

/** The colour `share` (0 to 1) of the way from `from` to `to`, channel by channel. */
export function blended(from: StyleColour, to: StyleColour, share: number): StyleColour {
  const [a, b] = [channels(from), channels(to)];
  const mixed = a.map((channel, index) => Math.round(channel + ((b[index] ?? channel) - channel) * share));
  return `#${mixed.map((channel) => channel.toString(HEX_BASE).padStart(CHANNEL_DIGITS, "0")).join("")}`;
}

/** The colour a colour scale gives `value`, its stops at `points` (ascending, one per colour). */
export function scaleColour(value: number, points: readonly number[], colours: readonly StyleColour[]): StyleColour | null {
  const first = colours[0];
  const last = colours.at(-1);
  if (first === undefined || last === undefined) return null;
  if (value <= (points[0] ?? value)) return first;
  if (value >= (points.at(-1) ?? value)) return last;
  const segment = points.findIndex((point, index) => value >= point && value <= (points[index + 1] ?? point));
  const [low = value, high = value] = [points[segment], points[segment + 1]];
  const [from, to] = [colours[segment] ?? first, colours[segment + 1] ?? last];
  return high === low ? from : blended(from, to, (value - low) / (high - low));
}

/** How much of the cell a data bar fills for `value` (0 to 1), between its `low` and `high` thresholds; where they meet, a value there is the highest. */
export function barShare(value: number, low: number, high: number): number {
  if (high <= low) return value >= high ? 1 : 0;
  return Math.min(1, Math.max(0, (value - low) / (high - low)));
}
