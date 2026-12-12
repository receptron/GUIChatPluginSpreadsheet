// The View's saved filter views: opened with the sheet's active view, picked, saved and deleted.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { computed, nextTick, ref, shallowRef } from "vue";
import { useFilterViews } from "../../src/vue/useFilterViews.ts";
import { NO_FILTER, hiddenRowsOf, type FilterState } from "../../src/vue/filterView.ts";
import type { SortState } from "../../src/vue/sortView.ts";
import { displayTexts } from "../../src/vue/copyRange.ts";
import type { SpreadsheetSheet } from "../../src/core/types.ts";

const ORDERS: SpreadsheetSheet = {
  name: "Orders",
  data: [
    ["Region", "Margin"],
    ["West", 0.3],
    ["East", 0.2],
    ["West", 0.1],
  ],
  filterViews: [
    { name: "West", filters: [{ column: "A", values: ["West"] }], sort: { column: "B", direction: "descending" } },
    { name: "East", filters: [{ column: "A", values: ["East"] }] },
  ],
  activeFilterView: "West",
};
const PLAIN: SpreadsheetSheet = { name: "Plain", data: [["h"], [1]] };

/** A View around the composable; with `lands` false every save is refused, as a save conflict or failure leaves the sheets. */
function harness(sheets: SpreadsheetSheet[], lands = true, workbookForm: (text: string) => string = (text) => text) {
  const resolvedSheets = ref(sheets);
  const activeSheetIndex = ref(0);
  const values = computed(() => (resolvedSheets.value[activeSheetIndex.value]?.data ?? []).map((row) => (Array.isArray(row) ? Array.from(row) : [])));
  const texts = computed(() => displayTexts(values.value));
  const filters = shallowRef<FilterState>(NO_FILTER);
  const sortState = ref<SortState | null>(null);
  const persistSheets = async (next: SpreadsheetSheet[]): Promise<void> => {
    if (lands) resolvedSheets.value = next;
  };
  const views = useFilterViews({
    resolvedSheets,
    activeSheetIndex,
    values,
    texts,
    workbookTexts: computed(() => texts.value.map((row) => row.map(workbookForm))),
    locale: ref("en"),
    filters,
    sortState,
    editableData: ref(""),
    persistSheets,
  });
  const hidden = (): number[] => [...hiddenRowsOf(texts.value, filters.value)];
  return { resolvedSheets, activeSheetIndex, filters, sortState, views, hidden };
}

describe("useFilterViews", () => {
  it("opens the sheet with its active view, and another sheet with its own", async () => {
    const view = harness([ORDERS, PLAIN]);
    assert.equal(view.views.picked.value, "West");
    assert.deepEqual(view.hidden(), [2]);
    assert.deepEqual(view.sortState.value, { col: 1, direction: "descending" });
    view.activeSheetIndex.value = 1;
    view.views.reopen(false);
    assert.equal(view.views.picked.value, null);
    assert.equal(view.filters.value.size, 0);
    assert.equal(view.sortState.value, null);
  });

  it("picks a view, and no view, as setting the filter and sort by hand would", () => {
    const view = harness([ORDERS]);
    view.views.pick("East");
    assert.deepEqual(view.hidden(), [1, 3]);
    assert.equal(view.sortState.value, null);
    view.views.pick(null);
    assert.equal(view.filters.value.size, 0);
  });

  it("opens a view's condition, and hands the download and a saved view the condition, not the texts it shows", async () => {
    const condition = { operator: ">", value: "0.15" };
    const view = harness([{ ...ORDERS, filterViews: [{ name: "Big", filters: [{ column: "B", condition }] }], activeFilterView: "Big" }]);
    assert.deepEqual(view.hidden(), [3]);
    const kept = [{ col: 1, shown: [], condition: { first: { operator: ">", value: "0.15" }, second: null } }];
    assert.deepEqual(view.views.activeFilters(), [kept]);
    await view.views.save("Mine");
    assert.deepEqual(view.resolvedSheets.value[0]?.filterViews, [
      { name: "Big", filters: [{ column: "B", condition }] },
      { name: "Mine", filters: [{ column: "B", condition }] },
    ]);
  });

  it("saves what is shown under a name, and deleting the picked view shows every row in stored order", async () => {
    const view = harness([ORDERS]);
    view.views.pick("East");
    await view.views.save("Mine");
    assert.deepEqual(
      view.views.sheetViews.value.views.map(({ name }) => name),
      ["West", "East", "Mine"],
    );
    assert.equal(view.views.picked.value, "Mine");
    view.views.pick("West");
    await view.views.remove("West");
    await nextTick();
    assert.equal(view.views.picked.value, null);
    assert.equal(view.filters.value.size, 0);
    assert.equal(view.sortState.value, null);
    assert.equal(view.resolvedSheets.value[0]?.activeFilterView, undefined);
  });

  it("waits for the sheets of another workbook before opening its view", async () => {
    const view = harness([PLAIN]);
    view.views.reopen(true);
    assert.equal(view.views.picked.value, null);
    view.resolvedSheets.value = [ORDERS];
    await nextTick();
    assert.equal(view.views.picked.value, "West");
  });
});

describe("useFilterViews when a save does not land", () => {
  it("keeps the picker, filter and sort as they were", async () => {
    const view = harness([ORDERS], false);
    await view.views.save("New");
    assert.equal(view.views.picked.value, "West");
    await view.views.remove("West");
    assert.equal(view.views.picked.value, "West");
    assert.deepEqual(view.hidden(), [2]);
    assert.deepEqual(view.sortState.value, { col: 1, direction: "descending" });
  });
});

describe("useFilterViews when the rows shown change while a save is on its way", () => {
  it("keeps the view picked meanwhile, whose rows the card shows", async () => {
    const view = harness([ORDERS]);
    const saving = view.views.save("Saved");
    view.views.pick("East");
    await saving;
    assert.equal(view.views.picked.value, "East");
    assert.deepEqual(view.hidden(), [1, 3]);
    assert.ok(Array.isArray(view.resolvedSheets.value[0]?.filterViews));
  });

  it("does not name the saved view over a filter or sort set by hand meanwhile", async () => {
    const byFilter = harness([ORDERS]);
    const filtering = byFilter.views.save("Saved");
    byFilter.filters.value = new Map(byFilter.filters.value);
    await filtering;
    assert.equal(byFilter.views.picked.value, "West");
    const bySort = harness([ORDERS]);
    const sorting = bySort.views.save("Saved");
    bySort.sortState.value = { col: 1, direction: "ascending" };
    await sorting;
    assert.equal(bySort.views.picked.value, "West");
  });

  it("names the saved view when nothing changed meanwhile", async () => {
    const view = harness([ORDERS]);
    await view.views.save("Saved");
    assert.equal(view.views.picked.value, "Saved");
  });
});

describe("useFilterViews after a tab edit", () => {
  it("opens the sheet the edit leaves at the same position with its own view, as deleting the first sheet does", async () => {
    const view = harness([ORDERS, PLAIN]);
    view.views.reopen(true);
    view.resolvedSheets.value = [PLAIN];
    await nextTick();
    assert.equal(view.views.picked.value, null);
    assert.equal(view.filters.value.size, 0);
    assert.equal(view.sortState.value, null);
  });
});

const dayFirstToMonthFirst = (text: string): string => text.replace(/^(\d\d)\/(\d\d)\//, "$2/$1/");

describe("useFilterViews when the sheet changes while a save is on its way", () => {
  it("leaves the other sheet's picker alone", async () => {
    const view = harness([ORDERS, PLAIN]);
    const saving = view.views.save("New");
    view.activeSheetIndex.value = 1;
    view.views.reopen(false);
    await saving;
    assert.equal(view.views.picked.value, null);
    assert.equal(view.filters.value.size, 0);
  });

  it("matches a view kept month-first on a card that shows dates day-first, and saves month-first", async () => {
    const dated: SpreadsheetSheet = {
      name: "Dated",
      data: [["Date"], ["04/03/2025"], ["01/12/2025"], ["04/03/2025"]],
      filterViews: [{ name: "March", filters: [{ column: "A", values: ["03/04/2025"] }] }],
      activeFilterView: "March",
    };
    const view = harness([dated], true, dayFirstToMonthFirst);
    assert.equal(view.views.picked.value, "March");
    assert.deepEqual(view.hidden(), [2]);
    assert.deepEqual(view.views.activeFilters(), [[{ col: 0, shown: ["03/04/2025"] }]]);
    await view.views.save("Again");
    const saved = view.resolvedSheets.value[0]?.filterViews;
    assert.ok(Array.isArray(saved));
    assert.deepEqual(saved[1], { name: "Again", filters: [{ column: "A", values: ["03/04/2025"] }] });
  });
});

const swapDayMonth = (text: string): string => text.replace(/^(\d\d)\/(\d\d)\//, "$2/$1/");

describe("useFilterViews when the card's locale changes", () => {
  const DATED: SpreadsheetSheet = {
    name: "Dated",
    data: [["Date"], ["03/04/2025"], ["12/01/2025"], ["03/04/2025"]],
    filterViews: [{ name: "March", filters: [{ column: "A", values: ["03/04/2025"] }] }],
    activeFilterView: "March",
  };

  it("keeps the rows the picked view shows when dates start reading day-first, and back", async () => {
    const locale = ref("ja");
    const resolvedSheets = ref([DATED]);
    const values = computed(() => (resolvedSheets.value[0]?.data ?? []).map((row) => (Array.isArray(row) ? Array.from(row) : [])));
    const workbookTexts = computed(() => displayTexts(values.value));
    const texts = computed(() => workbookTexts.value.map((row) => row.map((text) => (locale.value === "ja" ? swapDayMonth(text) : text))));
    const filters = shallowRef<FilterState>(NO_FILTER);
    const sortState = ref<SortState | null>(null);
    const views = useFilterViews({
      resolvedSheets,
      activeSheetIndex: ref(0),
      values,
      texts,
      workbookTexts,
      locale,
      filters,
      sortState,
      editableData: ref(""),
      persistSheets: async () => {},
    });
    const hidden = (): number[] => [...hiddenRowsOf(texts.value, filters.value)];
    assert.equal(views.picked.value, "March");
    assert.deepEqual(hidden(), [2]);
    locale.value = "en";
    await nextTick();
    assert.deepEqual(hidden(), [2]);
    locale.value = "ja";
    await nextTick();
    assert.deepEqual(hidden(), [2]);
  });
});
