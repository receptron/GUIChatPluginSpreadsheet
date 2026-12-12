// The entries of a sheet's `columns` or `rows`, each covering a span of indexes and setting some parts,
// resolved into disjoint spans: where entries overlap, a later one wins for each part it sets.

export interface AxisParts {
  /** A column's width or a row's height, in pixels. */
  size?: number;
  hidden?: boolean;
  /** The outline level Excel's Group gives it, 1 to 7; left out when it is in no group. */
  level?: number;
  /** Set on the summary row below, or the column right of, a group shown collapsed. */
  collapsed?: boolean;
}

/** Indexes `first` to `last`, 0-based and both included, with the parts set over them. */
export interface AxisSpan extends AxisParts {
  first: number;
  last: number;
}

/** The parts `parts` sets, those left undefined dropped. */
export const setParts = ({ size, hidden, level, collapsed }: AxisParts): AxisParts => ({
  ...(size === undefined ? {} : { size }),
  ...(hidden === undefined ? {} : { hidden }),
  ...(level === undefined ? {} : { level }),
  ...(collapsed === undefined ? {} : { collapsed }),
});

/** The parts `entries` set at `index`, a later entry's over an earlier one's. */
export const partsAt = (entries: readonly AxisSpan[], index: number): AxisParts =>
  Object.assign({}, ...entries.filter(({ first, last }) => first <= index && index <= last).map(setParts));

/** `entries` as sorted, disjoint spans, each with the parts that hold all along it; indexes no entry sets are in none. */
export function resolvedSpans(entries: readonly AxisSpan[]): AxisSpan[] {
  const cuts = [...new Set(entries.flatMap(({ first, last }) => [first, last + 1]))].toSorted((a, b) => a - b);
  return cuts.slice(0, -1).flatMap((first, index): AxisSpan[] => {
    const parts = partsAt(entries, first);
    const last = (cuts[index + 1] ?? first + 1) - 1;
    return Object.keys(parts).length === 0 ? [] : [{ first, last, ...parts }];
  });
}

/** The span of `spans` holding `index`, if any. */
export const spanAt = (spans: readonly AxisSpan[], index: number): AxisSpan | undefined => spans.find(({ first, last }) => first <= index && index <= last);

/** Whether `index` is hidden in `spans`. */
export const isHiddenAt = (spans: readonly AxisSpan[], index: number): boolean => spanAt(spans, index)?.hidden === true;

/** The spans `spans` hide, without their other parts. */
export const hiddenSpans = (spans: readonly AxisSpan[]): { first: number; last: number }[] =>
  spans.filter(({ hidden }) => hidden === true).map(({ first, last }) => ({ first, last }));
