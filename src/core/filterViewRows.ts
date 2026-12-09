// Which data rows a filter view hides: a row hides when, in some filtered column, the text the card shows
// is not one the filter keeps. Row 1 (index 0) is the header and always shows; a row too short to reach a
// column reads there as the empty text.

import type { ViewColumnFilter } from "./filterViews";

const textAt = (texts: readonly (readonly string[])[], row: number, col: number): string => texts[row]?.[col] ?? "";

/** The 0-based data rows of `texts` that `filters` hide. */
export function rowsHiddenByFilters(texts: readonly (readonly string[])[], filters: readonly ViewColumnFilter[]): Set<number> {
  if (filters.length === 0) return new Set();
  const kept = filters.map(({ col, shown }) => ({ col, shown: new Set(shown) }));
  const rows = texts.map((_, row) => row).slice(1);
  return new Set(rows.filter((row) => kept.some(({ col, shown }) => !shown.has(textAt(texts, row, col)))));
}
