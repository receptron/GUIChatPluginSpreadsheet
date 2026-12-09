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
        [...rowsHiddenByFilters(texts, view.filters, [])].toSorted((a, b) => a - b),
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

describe("a view with a condition on the card", () => {
  const values = [
    ["h", "n"],
    ["West", 30],
    ["East", 10],
    ["West", 5],
    [null, 25],
  ];
  const texts = displayTexts(values);
  const above20 = { first: { operator: ">" as const, value: "20" }, second: null };
  const view: FilterView = { name: "Big", filters: [{ col: 1, shown: [], condition: above20 }], sort: null };

  it("hides the texts no row meeting it shows, and saves the condition back while the column is left alone", () => {
    const state = stateOfView(view, values, texts, "en");
    assert.deepEqual([...hiddenRowsOf(texts, state.filters)], [2, 3]);
    assert.deepEqual(filtersOfState(state.filters, values, texts, "en"), view.filters);
    const elsewhere = withColumnFilter(state.filters, 0, new Set(["East"]));
    assert.deepEqual(filtersOfState(elsewhere, values, texts, "en"), [{ col: 0, shown: ["West", ""] }, view.filters[0]]);
  });

  it("turns the column into a value list once its menu changes it, and keeps a condition that hides nothing", () => {
    const state = stateOfView(view, values, texts, "en");
    const edited = withColumnFilter(state.filters, 1, toggledValue(state.filters.get(1) ?? new Set(), "5"));
    assert.deepEqual(filtersOfState(edited, values, texts, "en"), [{ col: 1, shown: ["5", "25", "30"] }]);
    const all = { ...view, filters: [{ col: 1, shown: [], condition: { first: { operator: "<>" as const, value: "x" }, second: null } }] };
    const kept = stateOfView(all, values, texts, "en");
    assert.equal(kept.filters.get(1)?.size, 0);
    assert.deepEqual(filtersOfState(kept.filters, values, texts, "en"), all.filters);
  });

  it("never hides on the card a row the view keeps, and hides the rest unless a kept row reads alike (generated)", () => {
    const seed = 1334;
    const random = seededRandom(seed);
    const operators = ["=", "<>", "<", "<=", ">", ">="] as const;
    Array.from({ length: 400 }).forEach((_, round) => {
      const sheet = generatedSheet(random);
      const shown = displayTexts(sheet);
      const condition = { first: { operator: pick(random, operators), value: pick(random, ["1", "2", "west", "W*", ""]) }, second: null };
      const conditioned: FilterView = { name: "c", filters: [{ col: Math.floor(random() * WIDTH), shown: [], condition }], sort: null };
      const card = hiddenRowsOf(shown, stateOfView(conditioned, sheet, shown, "en").filters);
      const rule = rowsHiddenByFilters(shown, conditioned.filters, sheet);
      [...card].forEach((row) => assert.ok(rule.has(row), `seed ${seed} round ${round}: row ${row}`));
      const keptTexts = new Set(shown.flatMap((cells, row) => (row > 0 && !rule.has(row) ? [cells[conditioned.filters[0]?.col ?? 0] ?? ""] : [])));
      [...rule]
        .filter((row) => !keptTexts.has(shown[row]?.[conditioned.filters[0]?.col ?? 0] ?? ""))
        .forEach((row) => assert.ok(card.has(row), `seed ${seed} round ${round}: row ${row}`));
    });
  });
});
