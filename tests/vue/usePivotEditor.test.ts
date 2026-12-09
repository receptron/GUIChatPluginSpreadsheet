// The pivot field editor and undo wired as the View wires them: a pivot's entry is part of the workbook's
// shape, so a change saved from the editor leaves no older cell edit for Undo to take back in its place.

import { describe, expect, it } from "vitest";
import { ref } from "vue";
import { usePivotEditor } from "../../src/vue/usePivotEditor";
import { useEditHistory } from "../../src/vue/useEditHistory";
import { withFieldMoved } from "../../src/vue/pivotFieldMoves";
import type { SpreadsheetSheet } from "../../src/core/types";

const PIVOT = { source: "A1:C3", at: "E1", rows: ["Region"], values: ["Sales"] };
const workbook = (a1: string): SpreadsheetSheet[] => [
  {
    name: "S",
    data: [
      [{ v: a1 }, { v: "Region" }, { v: "Sales" }],
      [{ v: "" }, { v: "East" }, { v: 1 }],
      [{ v: "" }, { v: "West" }, { v: 2 }],
    ],
    pivots: [PIVOT],
  },
];

function wired() {
  const resolvedSheets = ref(workbook("before"));
  const editableData = ref(JSON.stringify(resolvedSheets.value));
  const saved: SpreadsheetSheet[][] = [];
  const persistSheets = async (sheets: SpreadsheetSheet[]): Promise<void> => {
    saved.push(sheets);
    resolvedSheets.value = sheets;
  };
  const history = useEditHistory({ editableData, persistSheets, afterStep: () => undefined });
  history.record(workbook("before"), workbook("after"));
  const editor = usePivotEditor({
    resolvedSheets,
    activeSheetIndex: ref(0),
    editableData,
    persistSheets,
    latestSheets: () => resolvedSheets.value,
    beforeSave: () => history.clear(),
  });
  const opened = editor.pivots.value[0];
  if (opened === undefined) throw new Error("the pivot is not shown");
  editor.toggle(opened);
  return { history, editor, saved };
}

describe("usePivotEditor with undo", () => {
  it("clears the history when a change is saved, so Undo has no older cell edit to take back", async () => {
    const { history, editor, saved } = wired();
    expect(history.canUndo.value).toBe(true);
    await editor.apply((entry) => withFieldMoved(entry, { field: "Sales", from: "list", index: -1, to: "values" }));
    expect(saved).toHaveLength(1);
    expect(history.canUndo.value).toBe(false);
  });
  it("keeps the history when the change is refused, as nothing is saved", async () => {
    const { history, editor, saved } = wired();
    await editor.apply((entry) => withFieldMoved(entry, { field: "Region", from: "rows", index: 0, to: "list" }));
    expect(editor.refusal.value).toMatch(/row field/);
    expect(saved).toHaveLength(0);
    expect(history.canUndo.value).toBe(true);
  });
});
