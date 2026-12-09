// The host handing an inline workbook's edit back to the View that made it: recognised once, so the View
// stays on its sheet, and never again, so a result shown later (the same one included) is loaded.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ref } from "vue";
import type { ToolResult } from "gui-chat-protocol/vue";
import { useSheetFile } from "../../src/vue/useSheetFile.ts";
import en from "../../src/lang/en.ts";
import type { SpreadsheetSheet, SpreadsheetToolData } from "../../src/core/types.ts";

const workbook = (name: string): SpreadsheetSheet[] => [{ name, data: [[1]] }];

function inlineView() {
  const result = ref<ToolResult<SpreadsheetToolData>>({ toolName: "t", uuid: "u", message: "", title: "t", data: { sheets: workbook("A") } });
  const file = useSheetFile({
    runtime: undefined,
    selectedResult: () => result.value,
    messages: ref(en),
    activeSheetIndex: ref(0),
    closeCellEditor: () => false,
    onFileReplaced: () => undefined,
    emitUpdate: (updated) => {
      result.value = updated;
    },
  });
  return { file, result };
}

describe("adoptOwnUpdate", () => {
  it("knows the View's own edit coming back once, then no longer", async () => {
    const { file, result } = inlineView();
    const edited = workbook("Edited");
    await file.persistSheets(edited);
    assert.equal(file.adoptOwnUpdate(result.value.data?.sheets), true);
    assert.equal(file.adoptOwnUpdate(result.value.data?.sheets), false);
  });

  it("does not take another result for its own, nor its own after another came", async () => {
    const { file } = inlineView();
    const edited = workbook("Edited");
    await file.persistSheets(edited);
    assert.equal(file.adoptOwnUpdate(workbook("Other")), false);
    assert.equal(file.adoptOwnUpdate(edited), false);
    assert.equal(file.adoptOwnUpdate("artifacts/spreadsheets/x.json"), false);
  });
});
