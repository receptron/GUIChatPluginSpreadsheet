// The filter menu's and slicers' edits on the card's filter: a conditioned column keeps its condition through ticks, a
// condition applied replaces a plain list, and Remove keeps the rows that show as a plain list.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { computed, ref, shallowRef } from "vue";
import type { ViewCondition } from "../../src/core/filterCondition.ts";
import { ConditionHiddenTexts, NO_FILTER, hiddenRowsOf, type FilterState } from "../../src/vue/filterView.ts";
import { filtersOfState, stateOfView } from "../../src/vue/filterViewState.ts";
import { slicerButtons, slicerClick } from "../../src/vue/slicerState.ts";
import { useFilterMenuCondition } from "../../src/vue/useFilterMenuCondition.ts";

const OVER_20: ViewCondition = { first: { operator: ">", value: "20" }, second: null };
const VALUES = [
  ["N", "K"],
  [5, "a"],
  [25, "b"],
  [45, "a"],
  [10, "c"],
];
const TEXTS = VALUES.map((row) => row.map(String));

function harness(filters: FilterState, col: number | null = 0) {
  const state = shallowRef<FilterState>(filters);
  const menuCol = ref<number | null>(col);
  const edits = useFilterMenuCondition({ filters: state, menuCol, values: computed(() => VALUES), texts: computed(() => TEXTS), locale: ref("en-US") });
  const shownRows = () => [1, 2, 3, 4].filter((row) => !hiddenRowsOf(TEXTS, state.value).has(row));
  const saved = () => filtersOfState(state.value, VALUES, TEXTS, "en-US");
  return { state, menuCol, edits, shownRows, saved };
}

const conditioned = (shown: string[]): FilterState =>
  stateOfView({ name: "V", filters: [{ col: 0, shown, condition: OVER_20 }], sort: null }, VALUES, TEXTS, "en-US").filters;

describe("useFilterMenuCondition", () => {
  it("shows the column's condition and the texts it keeps, none for a plain list or no menu", () => {
    const { edits, menuCol } = harness(conditioned([]));
    assert.deepEqual(edits.menuCondition.value, OVER_20);
    assert.deepEqual(edits.conditionKept.value, new Set(["25", "45"]));
    menuCol.value = null;
    assert.equal(edits.menuCondition.value, null);
    assert.deepEqual(harness(new Map([[0, new Set(["5"])]])).edits.conditionKept.value, new Set());
  });

  it("gives any column's kept texts for its slicer: the texts meeting its condition, none without one", () => {
    const { edits, menuCol } = harness(conditioned([]), null);
    assert.deepEqual(edits.conditionKeptOf(0), new Set(["25", "45"]));
    assert.deepEqual(edits.conditionKeptOf(1), new Set());
    assert.deepEqual(edits.conditionKeptOf(-1), new Set());
    assert.deepEqual(edits.conditionKeptOf(99), new Set());
    menuCol.value = 0;
    assert.deepEqual(edits.conditionKept.value, edits.conditionKeptOf(0));
    assert.deepEqual(harness(new Map([[0, new Set(["5"])]])).edits.conditionKeptOf(0), new Set());
    assert.deepEqual(harness(NO_FILTER).edits.conditionKeptOf(0), new Set());
  });

  it("leaves the rows unchanged when a slicer asks to hide a kept text, which is why the slicer disables it", () => {
    const { edits, shownRows } = harness(conditioned(["5"]), null);
    const column = ["5", "10", "25", "45"];
    const before = shownRows();
    edits.setHiddenOf(0, slicerClick(column, new Set(["10"]), "25", true));
    assert.deepEqual(shownRows(), before);
    assert.deepEqual(
      slicerButtons(column, new Set(["10"]), edits.conditionKeptOf(0))
        .filter((button) => button.kept)
        .map(({ text }) => text),
      ["25", "45"],
    );
  });

  it("keeps the condition's rows when a slicer shows only a value it does not keep", () => {
    const { edits, shownRows } = harness(conditioned([]), null);
    edits.setHiddenOf(0, slicerClick(["5", "10", "25", "45"], new Set(), "10", false));
    assert.deepEqual(shownRows(), [2, 3, 4]);
  });

  it("keeps the condition through a tick, adding the ticked value's rows", () => {
    const { edits, shownRows, saved, state } = harness(conditioned([]));
    assert.deepEqual(shownRows(), [2, 3]);
    edits.setHiddenOf(0, new Set(["5"]));
    assert.deepEqual(shownRows(), [2, 3, 4]);
    assert.ok(state.value.get(0) instanceof ConditionHiddenTexts);
    assert.deepEqual(saved(), [{ col: 0, shown: ["10"], condition: OVER_20 }]);
  });

  it("cannot hide a value the condition keeps", () => {
    const { edits, shownRows } = harness(conditioned([]));
    edits.setHiddenOf(0, new Set(["5", "10", "25", "45"]));
    assert.deepEqual(shownRows(), [2, 3]);
  });

  it("applies a condition in place of a plain list, and keeps the list of an edited condition", () => {
    const plain = harness(new Map([[0, new Set(["5"])]]));
    plain.edits.setMenuCondition(OVER_20);
    assert.deepEqual(plain.saved(), [{ col: 0, shown: [], condition: OVER_20 }]);
    assert.deepEqual(plain.shownRows(), [2, 3]);
    const edited = harness(conditioned(["5"]));
    const over40: ViewCondition = { first: { operator: ">", value: "40" }, second: null };
    edited.edits.setMenuCondition(over40);
    assert.deepEqual(edited.saved(), [{ col: 0, shown: ["5"], condition: over40 }]);
    assert.deepEqual(edited.shownRows(), [1, 3]);
    const none = harness(NO_FILTER);
    none.edits.setMenuCondition(OVER_20);
    assert.deepEqual(none.shownRows(), [2, 3]);
  });

  it("removes a condition keeping the rows that show, as a plain list, and the whole filter when all show", () => {
    const { edits, shownRows, saved } = harness(conditioned(["5"]));
    edits.setMenuCondition(null);
    assert.deepEqual(shownRows(), [1, 2, 3]);
    assert.deepEqual(saved(), [{ col: 0, shown: ["5", "25", "45"] }]);
    const all = harness(stateOfView({ name: "V", filters: [{ col: 0, shown: ["5", "10"], condition: OVER_20 }], sort: null }, VALUES, TEXTS, "en-US").filters);
    all.edits.setMenuCondition(null);
    assert.equal(all.state.value.size, 0);
  });

  it("edits a plain column as before, and does nothing without a menu column", () => {
    const { edits, state, menuCol } = harness(NO_FILTER);
    edits.setHiddenOf(1, new Set(["a"]));
    assert.deepEqual(state.value.get(1), new Set(["a"]));
    menuCol.value = null;
    edits.setMenuCondition(OVER_20);
    assert.equal(state.value.has(0), false);
  });
});
