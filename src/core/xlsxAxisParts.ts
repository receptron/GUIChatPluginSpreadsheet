// What a column's `<col>` or a row's `<row>` (or the sheet's default row) sets, as a layout span's parts: its size in
// pixels when the file says it was set by hand, and whether it is hidden. Pure.

import type { AxisParts, AxisSpan } from "./axisSpans";
import { isOn } from "./xlsxDataTableImport";

/** How an axis's stored size becomes pixels, and the most pixels the layout holds. */
export interface SizeUnit {
  toPx: (stored: number) => number;
  largestPx: number;
}

// An xsd:double at or above 0 as a file writes a size: decimal digits, maybe a fraction and an exponent.
const STORED_SIZE = /^\s*\+?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?\s*$/;

/** A stored size as a number, or null when it is not one at or above 0. */
function storedNumber(written: string | undefined): number | null {
  const value = written !== undefined && STORED_SIZE.test(written) ? Number(written) : Number.NaN;
  return Number.isFinite(value) ? value : null;
}

/** The parts a stored size `written` sets when `custom` is on: its pixels, capped at the largest; hidden when it comes
 *  to none, as Excel hides a zero width or height. None when the size is not set by hand or cannot be read. */
export function sizeParts(written: string | undefined, custom: string | undefined, unit: SizeUnit): AxisParts {
  const stored = isOn(custom) ? storedNumber(written) : null;
  if (stored === null) return {};
  const px = unit.toPx(stored);
  return px <= 0 ? { hidden: true } : { size: Math.min(px, unit.largestPx) };
}

/** `parts` with `hidden` on when `flag` is. */
export const withHiddenFlag = (parts: AxisParts, flag: string | undefined): AxisParts => (isOn(flag) ? { ...parts, hidden: true } : parts);

const sameParts = (a: AxisParts, b: AxisParts): boolean => a.size === b.size && a.hidden === b.hidden && a.level === b.level && a.collapsed === b.collapsed;

const OUTLINE_LEVEL = /^\s*[1-7]\s*$/;

/** `parts` with the outline level a `<row>` or `<col>` writes (1 to 7; 0 and others are no group) and its collapsed flag. */
export const withOutlineParts = (parts: AxisParts, attributes: ReadonlyMap<string, string>): AxisParts => {
  const level = attributes.get("outlineLevel");
  return {
    ...parts,
    ...(level !== undefined && OUTLINE_LEVEL.test(level) ? { level: Number(level) } : {}),
    ...(isOn(attributes.get("collapsed")) ? { collapsed: true } : {}),
  };
};

/** `spans` (sorted, disjoint) with each run of adjacent spans setting the same parts joined into one. */
export const joinedSpans = (spans: readonly AxisSpan[]): AxisSpan[] =>
  spans.reduce<AxisSpan[]>((joined, span) => {
    const previous = joined.at(-1);
    if (previous !== undefined && previous.last + 1 === span.first && sameParts(previous, span)) joined[joined.length - 1] = { ...previous, last: span.last };
    else joined.push(span);
    return joined;
  }, []);
