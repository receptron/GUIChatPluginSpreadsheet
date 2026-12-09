import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ref } from "vue";
import type { SpreadsheetCell } from "../../src/engine/index.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";
import { useMiniEditor } from "../../src/vue/useMiniEditor.js";
import type { Verdict } from "../../src/vue/useValidation.js";

/** A mini editor on one sheet whose rule lets in only "Low" and "High", refusing or flagging the rest; `protection` on the sheet if given. */
function editorWith(reject: boolean, protection?: unknown) {
  const sheet = { name: "S", data: [[{ v: "Low", s: { bold: true } }]], ...(protection === undefined ? {} : { protection }) };
  const editableData = ref(JSON.stringify([sheet]));
  const saved: SpreadsheetSheet[][] = [];
  const recorded: (SpreadsheetSheet[] | null)[] = [];
  const verdictOf = (_: { row: number; col: number }, cell: SpreadsheetCell): Verdict =>
    cell.v === "Low" || cell.v === "High" ? { kind: "accepted" } : { kind: reject ? "refused" : "flagged", text: "Low or High" };
  const editor = useMiniEditor({
    editableData,
    activeSheetIndex: ref(0),
    persistSheets: async (sheets) => void saved.push(sheets),
    verdictOf,
    recordEdit: (_, after) => void recorded.push(after),
    drawnGrid: () => ({ rows: 1, cols: 1 }),
  });
  editor.openMiniEditor(0, 0);
  return { editor, saved, recorded, editableData };
}

describe("useMiniEditor with a validation rule", () => {
  it("saves nothing its rule refuses, and says why", () => {
    const { editor, saved, recorded } = editorWith(true);
    editor.miniEditorValue.value = "Mid";
    editor.saveMiniEditor();
    assert.deepEqual(editor.miniEditorVerdict.value, { kind: "refused", text: "Low or High" });
    assert.equal(saved.length, 0);
    assert.equal(recorded.length, 0);
  });

  it("saves a value it flags, keeping the cell's style, and clears the verdict on the next value it accepts", () => {
    const { editor, saved, recorded } = editorWith(false);
    editor.saveChoice("Mid");
    assert.equal(editor.miniEditorVerdict.value.kind, "flagged");
    assert.deepEqual(saved[0]?.[0]?.data[0]?.[0], { v: "Mid", s: { bold: true } });
    editor.saveChoice("High");
    assert.deepEqual(editor.miniEditorVerdict.value, { kind: "accepted" });
    assert.equal(saved.length, 2);
    assert.equal(recorded.length, 2);
  });

  it("forgets the verdict when the editor moves to another cell", () => {
    const { editor } = editorWith(true);
    editor.saveChoice("Mid");
    editor.openMiniEditor(0, 0);
    assert.deepEqual(editor.miniEditorVerdict.value, { kind: "accepted" });
  });
});

describe("useMiniEditor's dropdown and checkbox on a protected sheet", () => {
  it("save nothing into a locked cell, and leave no verdict for a value the rule would refuse", () => {
    const { editor, saved, recorded } = editorWith(true, true);
    assert.equal(editor.miniEditorLocked.value, true);
    editor.saveChoice("High");
    editor.saveChoice(true);
    editor.saveChoice("Mid");
    assert.equal(saved.length, 0);
    assert.equal(recorded.length, 0);
    assert.deepEqual(editor.miniEditorVerdict.value, { kind: "accepted" });
  });

  it("save into a cell the sheet leaves unlocked, the rule still deciding", () => {
    const { editor, saved, recorded } = editorWith(true, { unlocked: ["A1"] });
    assert.equal(editor.miniEditorLocked.value, false);
    editor.saveChoice("High");
    editor.saveChoice("Mid");
    assert.deepEqual(
      saved.map((sheets) => sheets[0]?.data[0]?.[0]),
      [{ v: "High", s: { bold: true } }],
    );
    assert.equal(recorded.length, 1);
    assert.equal(editor.miniEditorVerdict.value.kind, "refused");
  });

  it("save nothing into a cell the agent locked after it was opened", () => {
    const { editor, saved, editableData } = editorWith(true);
    editableData.value = JSON.stringify([{ name: "S", data: [[{ v: "Low" }]], protection: true }]);
    editor.saveChoice("High");
    assert.equal(saved.length, 0);
  });
});
