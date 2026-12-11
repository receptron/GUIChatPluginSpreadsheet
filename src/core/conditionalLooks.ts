// What a sheet's conditional formats draw on each cell, rules taken in priority order as Excel takes
// them: every rule that holds for a cell draws, a higher rule's fill, colour, bold or italic winning
// over a lower one's, and a rule marked stopIfTrue that holds keeps every rule below it off that cell.
// A colour scale draws a fill, a data bar a bar and an icon set an icon, each at its own place in the order. Pure: the values
// come calculated, and so do the formula rules' answers (ruleTests.ts).

import type { ConditionalFormat, RuleArea, RuleStyle } from "./conditionalFormat";
import type { StyleColour } from "./styleColour";
import { iconBand, iconOf, type Icon } from "./iconSets";
import { barShare, duplicateKey, isRanked, isRuleNumber, keyCounts, meanOf, numbersOf, rankCutoff, scaleColour, thresholdValue } from "./rangeRules";

export interface RuleLook {
  style: RuleStyle;
  bar?: { share: number; color: StyleColour };
  /** An icon set's icon, and whether the value is shown beside it. */
  icon?: { icon: Icon; showValue: boolean };
}

/** The sheet's values before display formatting, and each formula rule's answers by rule index. */
export interface LookSources {
  values: readonly (readonly unknown[])[];
  /** Whether the formula a rule tests holds at a cell; only asked of formula, cell-value and text rules. */
  holds: (rule: number, row: number, col: number) => boolean;
}

/** What one rule draws on a cell, or null when it does not hold there. */
type CellDecision = (value: unknown, row: number, col: number) => RuleLook | null;

/** How far a sheet's cells reach: its row count and its widest row. */
export interface SheetExtent {
  rows: number;
  cols: number;
}

export const extentOf = (values: readonly (readonly unknown[])[]): SheetExtent => ({
  rows: values.length,
  cols: values.reduce((widest, row) => Math.max(widest, row.length), 0),
});

const span = (from: number, to: number): number[] => Array.from({ length: Math.max(0, to - from + 1) }, (_, offset) => from + offset);

/** The area's cells, clipped to the sheet's extent, row by row. */
export function cellsOf(area: RuleArea, extent: SheetExtent): { row: number; col: number }[] {
  const columns = span(area.left, Math.min(area.right, extent.cols - 1));
  return span(area.top, Math.min(area.bottom, extent.rows - 1)).flatMap((row) => columns.map((col) => ({ row, col })));
}

const looks = (format: ConditionalFormat, holds: boolean): RuleLook | null => (holds ? { style: format.style } : null);

/** How a rule that reads its whole range decides each cell, from the range's values. */
function rangeDecision(format: ConditionalFormat, rangeValues: readonly unknown[]): CellDecision | null {
  const numbers = numbersOf(rangeValues);
  if (format.type === "top" || format.type === "bottom") {
    const largest = format.type === "top";
    const cutoff = rankCutoff(numbers, format.rank, format.percent, largest);
    return (value) => looks(format, isRanked(value, cutoff, largest));
  }
  if (format.type === "aboveAverage" || format.type === "belowAverage") {
    const mean = meanOf(numbers);
    return (value) => looks(format, isRuleNumber(value) && mean !== null && (format.type === "aboveAverage" ? value > mean : value < mean));
  }
  if (format.type === "duplicate" || format.type === "unique") {
    const counts = keyCounts(rangeValues);
    const wanted = (count: number): boolean => (format.type === "duplicate" ? count > 1 : count === 1);
    return (value) => {
      const key = duplicateKey(value);
      return looks(format, key !== null && wanted(counts.get(key) ?? 0));
    };
  }
  return null;
}

/** How a colour scale or data bar draws each number of its range. */
function drawingDecision(format: ConditionalFormat, rangeValues: readonly unknown[]): CellDecision | null {
  const numbers = numbersOf(rangeValues);
  if (numbers.length === 0) return null;
  if (format.type === "colorScale") {
    const points = format.stops.map((stop) => thresholdValue(stop, numbers));
    // Stops of different kinds can only be ordered once the values are known; out of order, Excel's rule draws nothing either.
    if (points.some((point, index) => index > 0 && point < (points[index - 1] ?? point))) return () => null;
    return (value) => {
      const fill = isRuleNumber(value) ? scaleColour(value, points, format.colors) : null;
      return fill === null ? null : { style: { fill } };
    };
  }
  if (format.type === "dataBar") {
    const [low, high] = [thresholdValue(format.min, numbers), thresholdValue(format.max, numbers)];
    return (value) => (isRuleNumber(value) ? { style: {}, bar: { share: barShare(value, low, high), color: format.color } } : null);
  }
  return format.type === "iconSet" ? iconDecision(format, numbers) : null;
}

/** How an icon set draws each number of its range: the icon of the band the number falls in. */
function iconDecision(format: Extract<ConditionalFormat, { type: "iconSet" }>, numbers: readonly number[]): CellDecision {
  const points = format.stops.map((stop) => thresholdValue(stop, numbers));
  return (value) => {
    const icon = isRuleNumber(value) ? iconOf(format.icons, iconBand(value, points, format.stops), format.reverse) : undefined;
    return icon === undefined ? null : { style: {}, icon: { icon, showValue: format.showValue } };
  };
}

/** How rule `index` decides each cell. */
function decisionOf(format: ConditionalFormat, index: number, sources: LookSources, cells: { row: number; col: number }[]): CellDecision {
  const rangeValues = cells.map(({ row, col }) => sources.values[row]?.[col]);
  const decision = rangeDecision(format, rangeValues) ?? drawingDecision(format, rangeValues);
  if (decision) return decision;
  const testsFormula = format.type === "formula" || format.type === "cellValue" || format.type === "containsText";
  return testsFormula ? (_, row, col) => looks(format, sources.holds(index, row, col)) : () => null;
}

/** `lower` under `higher`: each part the higher rule sets wins. */
const under = (higher: RuleLook, lower: RuleLook): RuleLook => ({
  style: { ...lower.style, ...higher.style },
  ...((higher.bar ?? lower.bar) ? { bar: higher.bar ?? lower.bar } : {}),
  ...((higher.icon ?? lower.icon) ? { icon: higher.icon ?? lower.icon } : {}),
});

/** What every rule draws, by `row,col`, for each cell at least one rule holds on. */
export function conditionalLooks(formats: readonly ConditionalFormat[], sources: LookSources): ReadonlyMap<string, RuleLook> {
  const drawn = new Map<string, RuleLook>();
  const stopped = new Set<string>();
  const extent = extentOf(sources.values);
  formats.forEach((format, index) => {
    const cells = cellsOf(format.area, extent);
    const decide = decisionOf(format, index, sources, cells);
    cells.forEach(({ row, col }) => {
      const key = `${row},${col}`;
      if (stopped.has(key)) return;
      const look = decide(sources.values[row]?.[col], row, col);
      if (look === null) return;
      const higher = drawn.get(key);
      drawn.set(key, higher ? under(higher, look) : look);
      if (format.stopIfTrue) stopped.add(key);
    });
  });
  return drawn;
}
