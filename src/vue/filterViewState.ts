// A saved filter view as the View's own filter and sort (filterView.ts, sortView.ts), and back. Picking a
// view sets exactly the state a person would set by hand: each filtered column hides the values of its
// column the view does not keep, so the same rows show.

import type { FilterView, ViewColumnFilter } from "../core/filterViews";
import { NO_FILTER, columnValues, withColumnFilter, type FilterState } from "./filterView";
import type { SortState } from "./sortView";

export interface ViewState {
  filters: FilterState;
  sort: SortState | null;
}

type Grid = readonly (readonly unknown[])[];
type Texts = readonly (readonly string[])[];

/** The View's filter and sort that show `view` over the sheet's `values` and `texts`. */
export function stateOfView(view: FilterView, values: Grid, texts: Texts, locale: string): ViewState {
  const filters = view.filters.reduce<FilterState>((state, { col, shown }) => {
    const kept = new Set(shown);
    return withColumnFilter(state, col, new Set(columnValues(values, texts, col, locale).filter((text) => !kept.has(text))));
  }, NO_FILTER);
  return { filters, sort: view.sort === null ? null : { ...view.sort } };
}

/** The filters the View shows now, as a view keeps them: per column, its values that show. */
export function filtersOfState(filters: FilterState, values: Grid, texts: Texts, locale: string): ViewColumnFilter[] {
  return [...filters]
    .toSorted(([a], [b]) => a - b)
    .map(([col, hidden]) => ({ col, shown: columnValues(values, texts, col, locale).filter((text) => !hidden.has(text)) }));
}

/** The view the View shows now, under `name`. */
export const viewOfState = (name: string, { filters, sort }: ViewState, values: Grid, texts: Texts, locale: string): FilterView => ({
  name,
  filters: filtersOfState(filters, values, texts, locale),
  sort: sort === null ? null : { ...sort },
});
