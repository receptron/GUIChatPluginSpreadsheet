// Which data rows a filter view hides: a row hides when, in some filtered column, the text the card shows
// is not one the filter keeps and the calculated value there does not meet the filter's condition, if it has
// one (filterCondition.ts). Row 1 (index 0) is the header and always shows; a row too short to reach a
// column reads there as the empty text and a blank value.

import { meetsCondition } from "./filterCondition";
import type { ViewColumnFilter } from "./viewColumnFilter";

type Texts = readonly (readonly string[])[];
type Values = readonly (readonly unknown[])[];

const textAt = (texts: Texts, row: number, col: number): string => texts[row]?.[col] ?? "";

/** Whether some filter of `filters` holds a condition, which reads the calculated values. */
export const holdsCondition = (filters: readonly ViewColumnFilter[]): boolean => filters.some(({ condition }) => condition !== undefined);

/** Whether the row at `row` shows under one column's filter. */
function keeps(
  { col, shown, condition }: { col: number; shown: ReadonlySet<string>; condition: ViewColumnFilter["condition"] },
  texts: Texts,
  values: Values,
  row: number,
): boolean {
  return shown.has(textAt(texts, row, col)) || (condition !== undefined && meetsCondition(condition, values[row]?.[col]));
}

/** The 0-based data rows of `texts` that `filters` hide; `values` are the same cells calculated without display
 *  formatting, read only by a filter's condition. */
export function rowsHiddenByFilters(texts: Texts, filters: readonly ViewColumnFilter[], values: Values): Set<number> {
  if (filters.length === 0) return new Set();
  const kept = filters.map(({ col, shown, condition }) => ({ col, shown: new Set(shown), condition }));
  const rows = texts.map((_, row) => row).slice(1);
  return new Set(rows.filter((row) => kept.some((filter) => !keeps(filter, texts, values, row))));
}
