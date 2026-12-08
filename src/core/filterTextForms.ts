// A saved filter keeps each value as the workbook shows it with dates month-first (the reply's form, and an
// en-US card's), so a view saved under a day-first locale still matches its rows for every reader. The card
// and the Excel download show dates in the reader's order, so a filter crosses between the two forms row by
// row: the same cell's text in one form is its text in the other.

import type { ViewColumnFilter } from "./filterViews";

type Texts = readonly (readonly string[])[];

/** Each data row's text in column `col` of `from`, paired with its text in `to`; the first row of a text wins. */
function columnPairs(from: Texts, to: Texts, col: number): Map<string, string> {
  const pairs = new Map<string, string>();
  from.slice(1).forEach((row, index) => {
    const text = row[col] ?? "";
    if (!pairs.has(text)) pairs.set(text, to[index + 1]?.[col] ?? "");
  });
  return pairs;
}

/** `filters` with each kept text as the same cell shows it in `to`; a text no row of `from` shows stays as written. */
export function filtersInForm(filters: readonly ViewColumnFilter[], from: Texts, to: Texts): ViewColumnFilter[] {
  if (from === to) return [...filters];
  return filters.map(({ col, shown }) => {
    const pairs = columnPairs(from, to, col);
    return { col, shown: [...new Set(shown.map((text) => pairs.get(text) ?? text))] };
  });
}
