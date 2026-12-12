// The filter menu's and the slicers' edits on the card's filter (filterView.ts): a tick on a column holding a condition
// edits its list and keeps the condition, Apply sets a condition, and Remove turns the column into the list that shows
// now (filterConditionEdit.ts). A conditioned column stays a ConditionHiddenTexts, so saving a view or a download writes it.

import { computed, type ComputedRef, type Ref, type ShallowRef } from "vue";
import type { ViewCondition } from "../core/filterCondition";
import type { ViewColumnFilter } from "../core/viewColumnFilter";
import { tickedUnderCondition, textsMeeting, withAppliedCondition } from "./filterConditionEdit";
import { ConditionHiddenTexts, columnValues, withColumnFilter, type FilterState } from "./filterView";
import { hiddenTexts } from "./filterViewState";

export interface FilterMenuConditionSources {
  filters: ShallowRef<FilterState>;
  menuCol: Ref<number | null>;
  /** The sheet calculated with no row filtered, which the filters match. */
  values: ComputedRef<readonly (readonly unknown[])[]>;
  texts: ComputedRef<readonly (readonly string[])[]>;
  locale: Ref<string>;
}

const NO_TEXTS: ReadonlySet<string> = new Set();

export function useFilterMenuCondition({ filters, menuCol, values, texts, locale }: FilterMenuConditionSources) {
  /** The saved filter whose condition set column `col`, null for a plain list or none. */
  const conditionedFilter = (col: number): ViewColumnFilter | null => {
    const hidden = filters.value.get(col);
    return hidden instanceof ConditionHiddenTexts ? hidden.origin : null;
  };
  const keptBy = (condition: ViewCondition, col: number): Set<string> => textsMeeting(condition, col, values.value, texts.value);
  /** Column `col`'s texts some row shows by meeting its condition, which a tick or a slicer click cannot hide. */
  const conditionKeptOf = (col: number): ReadonlySet<string> => {
    const condition = conditionedFilter(col)?.condition;
    return condition === undefined ? NO_TEXTS : keptBy(condition, col);
  };
  const menuCondition = computed((): ViewCondition | null => (menuCol.value === null ? null : (conditionedFilter(menuCol.value)?.condition ?? null)));
  const conditionKept = computed((): ReadonlySet<string> => (menuCol.value === null ? NO_TEXTS : conditionKeptOf(menuCol.value)));

  const setFilter = (col: number, filter: ViewColumnFilter) => {
    filters.value = withColumnFilter(filters.value, col, hiddenTexts(filter, values.value, texts.value, locale.value));
  };
  /** Column `col` asked to hide `hidden` among its texts, its condition, if any, kept. */
  function setHiddenOf(col: number, hidden: ReadonlySet<string>) {
    const filter = conditionedFilter(col);
    if (filter?.condition === undefined) filters.value = withColumnFilter(filters.value, col, hidden);
    else setFilter(col, tickedUnderCondition(filter, hidden, columnValues(values.value, texts.value, col, locale.value), keptBy(filter.condition, col)));
  }
  /** The menu applies `condition` to its column, or removes the column's (null), keeping the rows that show. */
  function setMenuCondition(condition: ViewCondition | null) {
    const col = menuCol.value;
    if (col === null) return;
    if (condition !== null) setFilter(col, withAppliedCondition(conditionedFilter(col), col, condition));
    else filters.value = withColumnFilter(filters.value, col, new Set(filters.value.get(col) ?? NO_TEXTS));
  }
  return { menuCondition, conditionKept, conditionKeptOf, setHiddenOf, setMenuCondition };
}
