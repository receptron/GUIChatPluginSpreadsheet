// Undo and redo on a sheet protected after the edit: a step that would write a locked cell is not
// written, and the history is dropped, as Excel clears its undo list when a sheet is protected.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ref } from "vue";
import { touchesLockedCell } from "../../src/vue/lockedChanges.js";
import { useEditHistory } from "../../src/vue/useEditHistory.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";

const change = (sheet: number, row: number, col: number) => ({ sheet, row, col, before: { v: 1 }, after: { v: 2 } });
const sheetsWith = (protection?: unknown): SpreadsheetSheet[] => [
  { name: "A", data: [[{ v: 2 }, { v: 0 }]], ...(protection === undefined ? {} : { protection }) },
  { name: "B", data: [[{ v: 0 }]] },
];

describe("touchesLockedCell", () => {
  it("finds a change on a locked cell, on its own sheet only", () => {
    assert.equal(touchesLockedCell(sheetsWith(), [change(0, 0, 0)]), false);
    assert.equal(touchesLockedCell(sheetsWith(true), [change(0, 0, 0)]), true);
    assert.equal(touchesLockedCell(sheetsWith({ unlocked: ["A1"] }), [change(0, 0, 0)]), false);
    assert.equal(touchesLockedCell(sheetsWith({ unlocked: ["A1"] }), [change(0, 0, 0), change(0, 0, 1)]), true);
    assert.equal(touchesLockedCell(sheetsWith(true), [change(1, 0, 0)]), false);
    assert.equal(touchesLockedCell(sheetsWith(true), []), false);
    assert.equal(touchesLockedCell([], [change(3, 0, 0)]), false);
  });
});

describe("useEditHistory on a sheet protected after the edit", () => {
  function historyOver(after: SpreadsheetSheet[]) {
    const saved: SpreadsheetSheet[][] = [];
    const editableData = ref(JSON.stringify(after));
    const history = useEditHistory({ editableData, persistSheets: async (sheets) => void saved.push(sheets), afterStep: () => undefined });
    return { history, saved, editableData };
  }
  const before: SpreadsheetSheet[] = [{ name: "A", data: [[{ v: 1 }, { v: 0 }]] }];
  const after: SpreadsheetSheet[] = [{ name: "A", data: [[{ v: 2 }, { v: 0 }]] }];

  it("does not undo over a cell locked since, and drops the history", async () => {
    const { history, saved, editableData } = historyOver(after);
    history.record(before, after);
    editableData.value = JSON.stringify([{ ...after[0], protection: true }]);
    await history.undo();
    assert.equal(saved.length, 0);
    assert.equal(history.canUndo.value, false);
  });

  it("still undoes an edit to a cell left unlocked", async () => {
    const { history, saved, editableData } = historyOver(after);
    history.record(before, after);
    editableData.value = JSON.stringify([{ ...after[0], protection: { unlocked: ["A1"] } }]);
    await history.undo();
    assert.equal(saved.length, 1);
    assert.deepEqual(saved[0]?.[0]?.data[0]?.[0], { v: 1 });
  });
});
