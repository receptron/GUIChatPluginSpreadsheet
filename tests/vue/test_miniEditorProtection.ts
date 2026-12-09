// The cell editor on a protected sheet: a locked cell is shown but not saved, an unlocked one is saved,
// and a cell the agent locks after it was opened is not saved either.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ref } from "vue";
import { useMiniEditor } from "../../src/vue/useMiniEditor.js";
import { gridSizeOf } from "../../src/vue/editableCell.js";
import { readSheets } from "../../src/core/sheetGuards.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";

function editorOver(sheets: SpreadsheetSheet[]) {
  const saved: SpreadsheetSheet[][] = [];
  const editableData = ref(JSON.stringify(sheets));
  const activeSheetIndex = ref(0);
  const editor = useMiniEditor({
    editableData,
    activeSheetIndex,
    persistSheets: async (written) => {
      saved.push(written);
    },
    recordEdit: () => undefined,
    drawnGrid: () => gridSizeOf(readSheets(JSON.parse(editableData.value))?.[activeSheetIndex.value]?.data ?? []),
  });
  return { editor, saved, editableData, activeSheetIndex };
}

const model = (protection?: unknown): SpreadsheetSheet[] => [
  {
    name: "Model",
    data: [
      [{ v: "Rate" }, { v: 0.05 }],
      [{ v: "Total" }, { v: "=B1*100" }],
    ],
    ...(protection === undefined ? {} : { protection }),
  },
];

describe("useMiniEditor on a protected sheet", () => {
  it("shows a locked cell's formula but does not save over it", () => {
    const { editor, saved } = editorOver(model({ unlocked: ["B1"] }));
    editor.openMiniEditor(1, 1);
    assert.equal(editor.miniEditorOpen.value, true);
    assert.equal(editor.miniEditorLocked.value, true);
    assert.equal(editor.miniEditorFormula.value, "B1*100");
    editor.miniEditorFormula.value = "999";
    editor.saveMiniEditor();
    assert.equal(saved.length, 0);
  });

  it("saves an unlocked cell", () => {
    const { editor, saved } = editorOver(model({ unlocked: ["B1"] }));
    editor.openMiniEditor(0, 1);
    assert.equal(editor.miniEditorLocked.value, false);
    editor.miniEditorFormula.value = "0.07";
    editor.saveMiniEditor();
    assert.equal(saved.length, 1);
    assert.deepEqual(saved[0]?.[0]?.data[0]?.[1], { v: 0.07 });
    assert.deepEqual(saved[0]?.[0]?.protection, { unlocked: ["B1"] });
  });

  it("saves any cell of an unprotected sheet, and clears the lock when closed", () => {
    const locked = editorOver(model(true)).editor;
    locked.openMiniEditor(0, 0);
    assert.equal(locked.miniEditorLocked.value, true);
    locked.closeMiniEditor();
    assert.equal(locked.miniEditorLocked.value, false);
    const { editor, saved } = editorOver(model());
    editor.openMiniEditor(1, 1);
    assert.equal(editor.miniEditorLocked.value, false);
    editor.saveMiniEditor();
    assert.equal(saved.length, 1);
  });

  it("follows the sheet shown and the data as they change while the editor stays open", () => {
    const sheets = [
      ...model(),
      {
        name: "Locked",
        data: [
          [{ v: 1 }, { v: 2 }],
          [{ v: 3 }, { v: 4 }],
        ],
        protection: true,
      },
    ];
    const { editor, editableData, activeSheetIndex } = editorOver(sheets);
    editor.openMiniEditor(1, 1);
    assert.equal(editor.miniEditorLocked.value, false);
    activeSheetIndex.value = 1;
    assert.equal(editor.miniEditorLocked.value, true);
    activeSheetIndex.value = 0;
    assert.equal(editor.miniEditorLocked.value, false);
    editableData.value = JSON.stringify([{ ...sheets[0], protection: true }, sheets[1]]);
    assert.equal(editor.miniEditorLocked.value, true);
    editableData.value = "{ not json";
    assert.equal(editor.miniEditorLocked.value, false);
  });

  it("does not save a cell the sheet was protected over after it was opened", () => {
    const { editor, saved, editableData } = editorOver(model());
    editor.openMiniEditor(1, 1);
    editableData.value = JSON.stringify(model(true));
    editor.saveMiniEditor();
    assert.equal(saved.length, 0);
    assert.equal(editor.miniEditorLocked.value, true);
  });
});
