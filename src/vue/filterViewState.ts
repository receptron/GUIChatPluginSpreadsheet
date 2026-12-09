// A saved filter view as the View's own filter and sort (filterView.ts, sortView.ts), and back. Picking a
// view sets exactly the state a person would set by hand: each filtered column hides the values of its
// column the view does not keep, so the same rows show. A column with a condition hides a text when no row
// showing it meets the condition, and keeps the condition until its menu changes it.

import { meetsCondition } from "../core/filterCondition";
import type { FilterView, ViewColumnFilter } from "../core/filterViews";
import { ConditionHiddenTexts, NO_FILTER, columnValues, withColumnFilter, type FilterState } from "./filterView";
import type { SortState } from "./sortView";

export interface ViewState {
  filters: FilterState;
  sort: SortState | null;
}

type Grid = readonly (readonly unknown[])[];
type Texts = readonly (readonly string[])[];

/** The texts of column `col` some data row keeps under `filter`: those it lists, and those of the rows meeting its condition. */
function keptTexts({ col, shown, condition }: ViewColumnFilter, values: Grid, texts: Texts): Set<string> {
  if (condition === undefined) return new Set(shown);
  const met = texts.slice(1).flatMap((row, index) => (meetsCondition(condition, values[index + 1]?.[col]) ? [row[col] ?? ""] : []));
  return new Set([...shown, ...met]);
}

/** The texts of its column `filter` hides, remembering the filter when it holds a condition. */
function hiddenTexts(filter: ViewColumnFilter, values: Grid, texts: Texts, locale: string): ReadonlySet<string> {
  const kept = keptTexts(filter, values, texts);
  const hidden = columnValues(values, texts, filter.col, locale).filter((text) => !kept.has(text));
  return filter.condition === undefined ? new Set(hidden) : new ConditionHiddenTexts(hidden, filter);
}

/** The View's filter and sort that show `view` over the sheet's `values` and `texts`. */
export function stateOfView(view: FilterView, values: Grid, texts: Texts, locale: string): ViewState {
  const filters = view.filters.reduce<FilterState>(
    (state, filter) => withColumnFilter(state, filter.col, hiddenTexts(filter, values, texts, locale)),
    NO_FILTER,
  );
  return { filters, sort: view.sort === null ? null : { ...view.sort } };
}

/** The filters the View shows now, as a view keeps them: per column, its values that show, or the saved filter whose
 *  condition set the column. */
export function filtersOfState(filters: FilterState, values: Grid, texts: Texts, locale: string): ViewColumnFilter[] {
  return [...filters]
    .toSorted(([a], [b]) => a - b)
    .map(([col, hidden]) =>
      hidden instanceof ConditionHiddenTexts ? hidden.origin : { col, shown: columnValues(values, texts, col, locale).filter((text) => !hidden.has(text)) },
    );
}

/** The view the View shows now, under `name`. */
export const viewOfState = (name: string, { filters, sort }: ViewState, values: Grid, texts: Texts, locale: string): FilterView => ({
  name,
  filters: filtersOfState(filters, values, texts, locale),
  sort: sort === null ? null : { ...sort },
});
