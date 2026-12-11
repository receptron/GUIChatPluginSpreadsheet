// The sheet's saved filter views in the View: the one a sheet opens with is applied when the sheet is
// first shown, picking one sets the filter and sort it keeps (filterViewState.ts), and saving or deleting
// one edits the workbook as any edit is saved. Picking a view changes only which rows show and in what
// order, never the data. A view keeps its texts in the workbook's form (filterTextForms.ts), the card shows
// them in its own.

import { computed, ref, shallowRef, toRaw, watch, type ComputedRef, type Ref, type ShallowRef } from "vue";
import type { SpreadsheetSheet } from "../core/types";
import { readSheetViews, type FilterView, type SheetViews } from "../core/filterViews";
import type { ViewColumnFilter } from "../core/viewColumnFilter";
import { withViewDeleted, withViewSaved } from "../core/filterViewEdit";
import { filtersInForm } from "../core/filterTextForms";
import { openingFilters } from "../core/filteredEngineSheets";
import { NO_FILTER, type FilterState } from "./filterView";
import type { SortState } from "./sortView";
import { filtersOfState, stateOfView, viewOfState } from "./filterViewState";

export interface FilterViewSources {
  resolvedSheets: Ref<SpreadsheetSheet[]>;
  activeSheetIndex: Ref<number>;
  values: Ref<unknown[][]>;
  texts: Ref<string[][]>;
  /** The shown sheet's text with dates month-first, the form a view keeps. */
  workbookTexts: Ref<string[][]>;
  locale: Ref<string>;
  filters: ShallowRef<FilterState>;
  sortState: Ref<SortState | null>;
  editableData: Ref<string>;
  persistSheets: (sheets: SpreadsheetSheet[]) => Promise<void>;
}

interface ViewState {
  sources: FilterViewSources;
  sheetViews: ComputedRef<SheetViews>;
  picked: Ref<string | null>;
  saving: ShallowRef<boolean>;
}

/** Show `view` (or every row in stored order) on the card, and name it in the picker. */
function applyView({ sources, picked }: ViewState, view: FilterView | null) {
  const { values, texts, workbookTexts, locale, filters, sortState } = sources;
  picked.value = view?.name ?? null;
  const onCard = view === null ? null : { ...view, filters: filtersInForm(view.filters, workbookTexts.value, texts.value) };
  const state = onCard === null ? { filters: NO_FILTER, sort: null } : stateOfView(onCard, values.value, texts.value, locale.value);
  filters.value = state.filters;
  sortState.value = state.sort;
}

/** The filters the card shows now, as a view keeps them. */
function savedFilters({ values, texts, workbookTexts, locale, filters }: FilterViewSources): ViewColumnFilter[] {
  return filtersInForm(filtersOfState(filters.value, values.value, texts.value, locale.value), texts.value, workbookTexts.value);
}

/** Open the shown sheet's active view at first, and again on another sheet or workbook; answers `reopen`. */
function useViewOpening(state: ViewState): (waitForSheets: boolean) => void {
  const { resolvedSheets, activeSheetIndex } = state.sources;
  let opening = true;
  function openIfDue() {
    if (!opening || resolvedSheets.value[activeSheetIndex.value] === undefined) return;
    opening = false;
    applyView(state, state.sheetViews.value.active);
  }
  watch(resolvedSheets, openIfDue, { immediate: true });
  return (waitForSheets) => {
    opening = true;
    if (!waitForSheets) openIfDue();
  };
}

/** Keep the rows a filter shows when the card's locale changes how its dates read: the filter's texts are the
 *  card's, so they cross from the old card form to the new. The texts are read only while a filter is set. */
function useLocaleCarry({ values, texts, locale, filters }: FilterViewSources) {
  const shown = () => (filters.value.size > 0 ? { texts: texts.value, locale: locale.value } : null);
  watch(shown, (now, before) => {
    if (now === null || before === null || now.locale === before.locale) return;
    const kept = filtersInForm(filtersOfState(filters.value, values.value, before.texts, before.locale), before.texts, now.texts);
    filters.value = stateOfView({ name: "", filters: kept, sort: null }, values.value, now.texts, now.locale).filters;
  });
}

/** Save `sheets` edited on the sheet at `index`, answering whether they are what the View shows now on
 *  that same sheet: a refused or failed save, or a move to another sheet meanwhile, leaves the picker alone. */
async function commit({ sources, saving }: ViewState, sheets: SpreadsheetSheet[], index: number): Promise<boolean> {
  saving.value = true;
  sources.editableData.value = JSON.stringify(sheets, null, 2);
  try {
    await sources.persistSheets(sheets);
  } finally {
    saving.value = false;
  }
  return toRaw(sources.resolvedSheets.value) === sheets && sources.activeSheetIndex.value === index;
}

// The picker follows a save or delete only once it has landed, so it never names a view the sheet lacks.
async function saveView(state: ViewState, name: string) {
  const { sources, saving, picked } = state;
  const trimmed = name.trim();
  if (trimmed === "" || saving.value) return;
  const index = sources.activeSheetIndex.value;
  const { filters, sortState, values, texts, workbookTexts, locale } = sources;
  const onCard = viewOfState(trimmed, { filters: filters.value, sort: sortState.value }, values.value, texts.value, locale.value);
  const view: FilterView = { ...onCard, filters: filtersInForm(onCard.filters, texts.value, workbookTexts.value) };
  const saved = { filters: filters.value, sort: toRaw(sortState.value) };
  const landed = await commit(state, withViewSaved(sources.resolvedSheets.value, index, view), index);
  // A pick or filter change meanwhile replaced the state, so the picker would name rows the card no longer shows.
  if (landed && filters.value === saved.filters && toRaw(sortState.value) === saved.sort) picked.value = trimmed;
}

async function deleteView(state: ViewState, name: string) {
  if (state.saving.value) return;
  const index = state.sources.activeSheetIndex.value;
  const landed = await commit(state, withViewDeleted(state.sources.resolvedSheets.value, index, name), index);
  // The deleted view's rows and order go with it, so the picker's "no view" and the rows shown agree.
  if (landed && state.picked.value === name) applyView(state, null);
}

export function useFilterViews(sources: FilterViewSources) {
  const { resolvedSheets, activeSheetIndex } = sources;
  const sheetViews = computed(() => readSheetViews(resolvedSheets.value[activeSheetIndex.value] ?? {}));
  const state: ViewState = { sources, sheetViews, picked: ref<string | null>(null), saving: shallowRef(false) };
  const reopen = useViewOpening(state);
  useLocaleCarry(sources);
  const pick = (name: string | null) => applyView(state, sheetViews.value.views.find((view) => view.name === name) ?? null);
  /** Each sheet's active filter in the workbook's form: the card's own on the shown sheet. What the Excel download writes. */
  const activeFilters = () =>
    openingFilters(resolvedSheets.value).map((filters, index) => (index === activeSheetIndex.value ? savedFilters(sources) : filters));
  const save = (name: string) => saveView(state, name);
  const remove = (name: string) => deleteView(state, name);
  return { sheetViews, picked: state.picked, saving: state.saving, pick, save, remove, reopen, activeFilters };
}
