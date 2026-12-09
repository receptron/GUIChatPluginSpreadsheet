// The pivot field editor on a protected sheet: refused unless the protection allows "pivotTables", as Excel's
// "Use PivotTable & PivotChart" option; the reason shows once the pivot is open, and a change saves nothing.

import { describe, expect, it } from "vitest";
import { ref } from "vue";
import { usePivotEditor } from "../../src/vue/usePivotEditor";
import { withValueFunction } from "../../src/vue/pivotFieldMoves";
import type { SpreadsheetSheet } from "../../src/core/types";

const PIVOT = { source: "A1:B3", at: "E1", rows: ["Region"], values: ["Sales"] };

const sheetWith = (protection?: unknown): SpreadsheetSheet[] => [
  {
    name: "S",
    data: [
      [{ v: "Region" }, { v: "Sales" }],
      [{ v: "East" }, { v: 1 }],
      [{ v: "West" }, { v: 2 }],
    ],
    pivots: [PIVOT],
    ...(protection === undefined ? {} : { protection }),
  },
];

function opened(protection?: unknown) {
  const resolvedSheets = ref(sheetWith(protection));
  const saved: SpreadsheetSheet[][] = [];
  const persistSheets = async (sheets: SpreadsheetSheet[]): Promise<void> => {
    saved.push(sheets);
    resolvedSheets.value = sheets;
  };
  const editor = usePivotEditor({
    resolvedSheets,
    activeSheetIndex: ref(0),
    editableData: ref(JSON.stringify(resolvedSheets.value)),
    persistSheets,
    latestSheets: () => resolvedSheets.value,
    beforeSave: () => undefined,
  });
  const pivot = editor.pivots.value[0];
  if (pivot === undefined) throw new Error("the pivot is not shown");
  editor.toggle(pivot);
  return { editor, saved, resolvedSheets };
}

const apply = (editor: ReturnType<typeof opened>["editor"]) => editor.apply((entry) => withValueFunction(entry, 0, "AVERAGE"));

describe("the pivot field editor on a protected sheet", () => {
  it("shows why and saves nothing when the protection does not allow pivot tables", async () => {
    for (const protection of [true, { unlocked: ["A1:B3"] }, { allow: ["insertRows"] }]) {
      const { editor, saved } = opened(protection);
      expect(editor.refusal.value).toMatch(/protected and does not allow changing pivot tables/);
      await apply(editor);
      expect(saved).toHaveLength(0);
    }
  });

  it("saves the change when the protection allows pivot tables, or the sheet is not protected", async () => {
    for (const protection of [{ allow: ["pivotTables"] }, undefined, false]) {
      const { editor, saved } = opened(protection);
      expect(editor.refusal.value).toBe("");
      await apply(editor);
      expect(saved).toHaveLength(1);
    }
  });

  it("refuses a change once the sheet is protected after the pivot was opened", async () => {
    const { editor, saved, resolvedSheets } = opened();
    resolvedSheets.value = sheetWith(true);
    await apply(editor);
    expect(saved).toHaveLength(0);
    expect(editor.refusal.value).toMatch(/protected/);
  });
});
