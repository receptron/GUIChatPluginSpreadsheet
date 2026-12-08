// The sheet's saved filter views in the View: the one a sheet opens with is applied when the sheet is
// first shown, picking one sets the filter and sort it keeps (filterViewState.ts), and saving or deleting
// one edits the workbook as any edit is saved. Picking a view changes only which rows show and in what
// order, never the data.

import { computed, ref, shallowRef, toRaw, watch, type Ref, type ShallowRef } from "vue";
import type { SpreadsheetSheet } from "../core/types";
import { readSheetViews, type FilterView } from "../core/filterViews";
import { withViewDeleted, withViewSaved } from "../core/filterViewEdit";
import { NO_FILTER, type FilterState } from "./filterView";
import type { SortState } from "./sortView";
import { filtersOfState, stateOfView, viewOfState } from "./filterViewState";

export interface FilterViewSources {
  resolvedSheets: Ref<SpreadsheetSheet[]>;
  activeSheetIndex: Ref<number>;
  values: Ref<unknown[][]>;
  texts: Ref<string[][]>;
  locale: Ref<string>;
  filters: ShallowRef<FilterState>;
  sortState: Ref<SortState | null>;
  editableData: Ref<string>;
  persistSheets: (sheets: SpreadsheetSheet[]) => Promise<void>;
}

export function useFilterViews(sources: FilterViewSources) {
  const { resolvedSheets, activeSheetIndex, values, texts, locale, filters, sortState } = sources;
  const sheetViews = computed(() => readSheetViews(resolvedSheets.value[activeSheetIndex.value] ?? {}));
  const picked = ref<string | null>(null);
  const saving = shallowRef(false);
  // Set while the next sheets shown should open with their active view: at first, on another sheet or workbook.
  let opening = true;

  function apply(view: FilterView | null) {
    picked.value = view?.name ?? null;
    const state = view === null ? { filters: NO_FILTER, sort: null } : stateOfView(view, values.value, texts.value, locale.value);
    filters.value = state.filters;
    sortState.value = state.sort;
  }

  function openIfDue() {
    if (!opening || resolvedSheets.value[activeSheetIndex.value] === undefined) return;
    opening = false;
    apply(sheetViews.value.active);
  }
  watch(resolvedSheets, openIfDue, { immediate: true });

  /** Open the active sheet's view now if its sheets are shown, else once they are. */
  function reopen(waitForSheets: boolean) {
    opening = true;
    if (!waitForSheets) openIfDue();
  }

  const pick = (name: string | null) => apply(sheetViews.value.views.find((view) => view.name === name) ?? null);

  /** Save `sheets` edited on the sheet at `index`, answering whether they are what the View shows now on
   *  that same sheet: a refused or failed save, or a move to another sheet meanwhile, leaves the picker alone. */
  async function commit(sheets: SpreadsheetSheet[], index: number): Promise<boolean> {
    saving.value = true;
    sources.editableData.value = JSON.stringify(sheets, null, 2);
    try {
      await sources.persistSheets(sheets);
    } finally {
      saving.value = false;
    }
    return toRaw(resolvedSheets.value) === sheets && activeSheetIndex.value === index;
  }

  // The picker follows a save or delete only once it has landed, so it never names a view the sheet lacks.
  async function save(name: string) {
    const trimmed = name.trim();
    if (trimmed === "" || saving.value) return;
    const index = activeSheetIndex.value;
    const view = viewOfState(trimmed, { filters: filters.value, sort: sortState.value }, values.value, texts.value, locale.value);
    if (await commit(withViewSaved(resolvedSheets.value, index, view), index)) picked.value = trimmed;
  }

  async function remove(name: string) {
    if (saving.value) return;
    const index = activeSheetIndex.value;
    const landed = await commit(withViewDeleted(resolvedSheets.value, index, name), index);
    // The deleted view's rows and order go with it, so the picker's "no view" and the rows shown agree.
    if (landed && picked.value === name) apply(null);
  }

  /** The View's filter on the shown sheet and each other sheet's active view: what the Excel download writes. */
  const activeFilters = () =>
    resolvedSheets.value.map((sheet, index) =>
      index === activeSheetIndex.value ? filtersOfState(filters.value, values.value, texts.value, locale.value) : (readSheetViews(sheet).active?.filters ?? []),
    );

  return { sheetViews, picked, saving, pick, save, remove, reopen, activeFilters };
}
