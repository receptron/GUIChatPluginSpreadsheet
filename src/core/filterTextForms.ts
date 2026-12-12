// A saved filter keeps each value as the workbook shows it with dates month-first (the reply's form, and an
// en-US card's), so a view saved under a day-first locale still matches its rows for every reader. The card
// and the Excel download show dates in the reader's order, so a filter crosses between the two forms row by
// row: the same cell's text in one form is its text in the other.

import type { ViewColumnFilter } from "./viewColumnFilter";

type Texts = readonly (readonly string[])[];

/** Each text of column `col` in `from`, with every text its rows have in `to`: a typed "03/04/2025" and a date
 *  shown so month-first are one text in `from` but two in `to`. */
function columnPairs(from: Texts, to: Texts, col: number): Map<string, Set<string>> {
  const pairs = new Map<string, Set<string>>();
  from.slice(1).forEach((row, index) => {
    const text = row[col] ?? "";
    pairs.set(text, (pairs.get(text) ?? new Set()).add(to[index + 1]?.[col] ?? ""));
  });
  return pairs;
}

/** `filters` with each kept text as its cells show it in `to`, so every row kept in `from` is kept in `to` (two
 *  cells that read alike in `to` show together); a text no row of `from` shows stays as written, and a condition,
 *  which reads values, as it is. */
export function filtersInForm(filters: readonly ViewColumnFilter[], from: Texts, to: Texts): ViewColumnFilter[] {
  if (from === to) return [...filters];
  return filters.map((filter) => {
    const pairs = columnPairs(from, to, filter.col);
    return { ...filter, shown: [...new Set(filter.shown.flatMap((text) => [...(pairs.get(text) ?? [text])]))] };
  });
}
