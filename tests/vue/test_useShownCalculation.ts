// The shown sheet calculated as the card draws it: the rows the card's filter hides, and those another sheet's
// opening view hides, left out of SUBTOTAL and AGGREGATE; the unfiltered calculation itself while nothing is filtered.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ref, shallowRef } from "vue";
import { useActiveCalculation } from "../../src/vue/useActiveCalculation.ts";
import { useShownCalculation } from "../../src/vue/useShownCalculation.ts";
import { NO_CUSTOM_FUNCTIONS, type CustomFunctionSet } from "../../src/engine/customFunctions.ts";
import type { SpreadsheetSheet } from "../../src/core/types.ts";

const SALES: SpreadsheetSheet = {
  name: "Sales",
  data: [
    ["Region", "Amount"],
    ["West", 10],
    ["East", 20],
    ["West", 30],
    ["Total", "=SUBTOTAL(9,B2:B4)"],
  ],
  filterViews: [{ name: "East", filters: [{ column: "A", values: ["East", "Total"] }] }],
  activeFilterView: "East",
};
const REPORT: SpreadsheetSheet = { name: "Report", data: [["=SUBTOTAL(9,Sales!B2:B4)", "=SUBTOTAL(9,A2:A3)"], [1], [2]] };

function harness(sheets: SpreadsheetSheet[], active = 0) {
  const sources = {
    resolvedSheets: ref(sheets),
    activeSheetIndex: ref(active),
    customFunctions: shallowRef<CustomFunctionSet>(NO_CUSTOM_FUNCTIONS),
    locale: ref("en-US"),
  };
  const unfiltered = useActiveCalculation(sources);
  const cardFilteredRows = shallowRef<ReadonlySet<number> | null>(null);
  return { ...sources, unfiltered, cardFilteredRows, shown: useShownCalculation({ ...sources, cardFilteredRows, unfiltered }) };
}

describe("useShownCalculation", () => {
  it("is the unfiltered calculation itself while no sheet filters a row", () => {
    const { shown, unfiltered } = harness([{ ...SALES, activeFilterView: null }, REPORT]);
    assert.equal(shown.engineSheets.value, null);
    assert.equal(shown.values.value, unfiltered.values.value);
    assert.equal(shown.texts.value, unfiltered.texts.value);
    assert.equal(shown.values.value[4]?.[1], 60);
  });

  it("leaves out the rows the card's filter hides on the shown sheet, not those of the view it opened with", () => {
    const { shown, unfiltered, cardFilteredRows } = harness([SALES, REPORT]);
    assert.equal(shown.values.value[4]?.[1], 60);
    cardFilteredRows.value = new Set([2]);
    assert.equal(shown.values.value[4]?.[1], 40);
    assert.equal(shown.texts.value[4]?.[1], "40");
    assert.equal(unfiltered.values.value[4]?.[1], 60);
  });

  it("leaves out the rows another sheet's opening view hides, from a formula reading that sheet", () => {
    const { shown, cardFilteredRows } = harness([SALES, REPORT], 1);
    assert.deepEqual(shown.values.value[0], [20, 3]);
    cardFilteredRows.value = new Set([1]);
    assert.deepEqual(shown.values.value[0], [20, 2]);
  });

  it("counts a row hidden by hand as filtered only while the card filters", () => {
    const { shown, cardFilteredRows } = harness([{ ...SALES, activeFilterView: null, rows: [{ row: 3, hidden: true }] }, REPORT]);
    assert.equal(shown.values.value[4]?.[1], 60);
    cardFilteredRows.value = new Set();
    assert.equal(shown.values.value[4]?.[1], 40);
    cardFilteredRows.value = new Set([1]);
    assert.equal(shown.values.value[4]?.[1], 30);
  });

  it("follows a change of the stored view, and of the shown sheet", () => {
    const { shown, resolvedSheets, activeSheetIndex } = harness([SALES, REPORT], 1);
    resolvedSheets.value = [{ ...SALES, activeFilterView: null }, REPORT];
    assert.deepEqual(shown.values.value[0], [60, 3]);
    activeSheetIndex.value = 0;
    assert.equal(shown.values.value[4]?.[1], 60);
  });
});
