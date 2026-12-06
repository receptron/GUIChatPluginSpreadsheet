// The choices in a column's filter menu: its values narrowed by a search, and what ticking a value or
// "select all" does to the set of hidden texts. As in Excel, "select all" acts on the listed values
// only, so a search followed by it keeps or hides just the matches.

/** A list this long is cut, and the rest is reached by typing in the search box. */
export const MAX_LISTED_VALUES = 200;

export interface ListedValues {
  listed: string[];
  /** How many matching values were cut from the list. */
  more: number;
}

/** The values whose text holds `query`, ignoring case, cut at `limit`. */
export function listedValues(values: readonly string[], query: string, limit: number = MAX_LISTED_VALUES): ListedValues {
  const needle = query.toLowerCase();
  const matching = needle === "" ? [...values] : values.filter((value) => value.toLowerCase().includes(needle));
  return { listed: matching.slice(0, limit), more: Math.max(0, matching.length - limit) };
}

/** `hidden` with `text` shown if it was hidden, hidden if it was shown. */
export function toggledValue(hidden: ReadonlySet<string>, text: string): Set<string> {
  const next = new Set(hidden);
  if (next.has(text)) next.delete(text);
  else next.add(text);
  return next;
}

/** Whether every listed value shows; false for an empty list, where "select all" has nothing to tick. */
export const allListedShown = (listed: readonly string[], hidden: ReadonlySet<string>): boolean =>
  listed.length > 0 && listed.every((text) => !hidden.has(text));

/** `hidden` with every listed value shown (`show` true) or hidden (`show` false); others stay as they were. */
export function withListedShown(hidden: ReadonlySet<string>, listed: readonly string[], show: boolean): Set<string> {
  const next = new Set(hidden);
  listed.forEach((text) => {
    if (show) next.delete(text);
    else next.add(text);
  });
  return next;
}
