import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readSheetViews, storedView, type FilterView, type ViewSortDirection } from "../../src/core/filterViews.js";
import { rowsHiddenByFilters } from "../../src/core/filterViewRows.js";
import { NO_FILTER, columnValues, hiddenRowsOf, withColumnFilter, type FilterState } from "../../src/vue/filterView.js";
import { toggledValue } from "../../src/vue/filterChoices.js";
import { displayTexts } from "../../src/vue/copyRange.js";
import { filtersOfState, stateOfView, viewOfState } from "../../src/vue/filterViewState.js";
import { pick, seededRandom, type Random } from "../engine/seededRandom.ts";

const CELLS: readonly unknown[] = ["West", "East", "west", "", null, 1, 2.5, 1000, true, false, "1"];
const DIRECTIONS: readonly ViewSortDirection[] = ["ascending", "descending"];
const WIDTH = 4;

const generatedSheet = (random: Random): unknown[][] => [
  ["h1", "h2", "h3", "h4"],
  ...Array.from({ length: Math.floor(random() * 12) }, () => Array.from({ length: Math.floor(random() * (WIDTH + 1)) }, () => pick(random, CELLS))),
];

function generatedView(random: Random, texts: readonly (readonly string[])[]): FilterView {
  const present = [...new Set(texts.flat()), "", "Nowhere"];
  const columns = [...new Set(Array.from({ length: Math.floor(random() * 3) }, () => Math.floor(random() * (WIDTH + 1))))];
  const filters = columns.map((col) => ({ col, shown: [...new Set(Array.from({ length: Math.floor(random() * 4) }, () => pick(random, present)))] }));
  return { name: "v", filters, sort: random() < 0.5 ? null : { col: Math.floor(random() * WIDTH), direction: pick(random, DIRECTIONS) } };
}

/** The filter a person sets by hand in each column's menu: unticking every value the view does not keep. */
function byHand(view: FilterView, values: unknown[][], texts: string[][]): FilterState {
  return view.filters.reduce<FilterState>((state, { col, shown }) => {
    const unticked = columnValues(values, texts, col, "en")
      .filter((text) => !shown.includes(text))
      .reduce<ReadonlySet<string>>((hidden, text) => toggledValue(hidden, text), new Set());
    return withColumnFilter(state, col, unticked);
  }, NO_FILTER);
}

describe("stateOfView", () => {
  it("shows the same rows as the same filter set by hand, and as the view's own rule, for generated sheets", () => {
    const seed = 1108;
    const random = seededRandom(seed);
    Array.from({ length: 400 }).forEach(() => {
      const values = generatedSheet(random);
      const texts = displayTexts(values);
      const view = generatedView(random, texts);
      const state = stateOfView(view, values, texts, "en");
      const rows = [...hiddenRowsOf(texts, state.filters)].toSorted((a, b) => a - b);
      assert.deepEqual(
        rows,
        [...hiddenRowsOf(texts, byHand(view, values, texts))].toSorted((a, b) => a - b),
        `seed ${seed}`,
      );
      assert.deepEqual(
        rows,
        [...rowsHiddenByFilters(texts, view.filters)].toSorted((a, b) => a - b),
        `seed ${seed}`,
      );
      assert.deepEqual(state.sort, view.sort, `seed ${seed}`);
    });
  });
});

describe("viewOfState", () => {
  it("saves a view that, read back from the workbook's JSON, shows the same rows and sort", () => {
    const seed = 2108;
    const random = seededRandom(seed);
    Array.from({ length: 400 }).forEach(() => {
      const values = generatedSheet(random);
      const texts = displayTexts(values);
      const state = stateOfView(generatedView(random, texts), values, texts, "en");
      const saved = viewOfState("Saved", state, values, texts, "en");
      const read = readSheetViews({ filterViews: JSON.parse(JSON.stringify([storedView(saved)])) }).views[0];
      assert.ok(read, `seed ${seed}`);
      const again = stateOfView(read, values, texts, "en");
      assert.deepEqual(hiddenRowsOf(texts, again.filters), hiddenRowsOf(texts, state.filters), `seed ${seed}`);
      assert.deepEqual(again.sort, state.sort, `seed ${seed}`);
    });
  });

  it("keeps per filtered column the values that show, in sorted order", () => {
    const values = [["h"], ["b"], ["a"], [null], ["b"]];
    const texts = displayTexts(values);
    const filters = withColumnFilter(NO_FILTER, 0, new Set(["b"]));
    assert.deepEqual(filtersOfState(filters, values, texts, "en"), [{ col: 0, shown: ["a", ""] }]);
    assert.deepEqual(viewOfState("x", { filters: NO_FILTER, sort: null }, values, texts, "en"), { name: "x", filters: [], sort: null });
  });
});
