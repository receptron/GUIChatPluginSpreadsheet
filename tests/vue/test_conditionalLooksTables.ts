// A conditional-format rule reading a cell whose formula uses a structured reference: the rule's calculation carries the
// workbook's tables, so the cell answers what the card shows.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ref, shallowRef } from "vue";
import "../../src/engine/functions/index.js";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.js";
import { useConditionalLooks } from "../../src/vue/useConditionalLooks.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";

const SHEET: SpreadsheetSheet = {
  name: "S",
  tables: [{ name: "T", range: "A1:A3" }],
  data: [[{ v: "a" }, { v: "=SUM(T[a])" }], [{ v: 1 }], [{ v: 2 }]],
  conditionalFormats: [{ range: "B1", type: "formula", formula: "=$B1=3", style: { bold: true } }],
};

describe("a conditional format over a cell that reads a table", () => {
  it("holds where the cell's structured reference answers", () => {
    const looks = useConditionalLooks({
      resolvedSheets: ref([SHEET]),
      activeSheetIndex: ref(0),
      customFunctions: shallowRef(NO_CUSTOM_FUNCTIONS),
      locale: ref("en-US"),
      values: ref([["a", 3], [1], [2]]),
    });
    assert.deepEqual(looks.value.get("0,1")?.style, { bold: true });
  });
});
