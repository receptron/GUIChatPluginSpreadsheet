// The tab bar's edits saved one at a time, the active tab following its sheet once the save lands.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ref } from "vue";
import { useSheetTabs } from "../../src/vue/useSheetTabs.ts";
import type { SpreadsheetSheet } from "../../src/core/types.ts";

/** A View's state around the composable, with saves that land only when `land` is called. */
function harness(names: string[]) {
  const resolvedSheets = ref<SpreadsheetSheet[]>(names.map((name) => ({ name, data: [[1]] })));
  const activeSheetIndex = ref(0);
  const editableData = ref("");
  const landing: (() => void)[] = [];
  const persistSheets = (sheets: SpreadsheetSheet[]): Promise<void> =>
    new Promise((resolve) =>
      landing.push(() => {
        resolvedSheets.value = sheets;
        resolve();
      }),
    );
  const tabs = useSheetTabs({ resolvedSheets, activeSheetIndex, editableData, persistSheets, beforeChange: () => undefined });
  const land = async (): Promise<void> => {
    landing.shift()?.();
    await new Promise((resolve) => setImmediate(resolve));
  };
  const shownNames = (): string[] => resolvedSheets.value.map((sheet) => sheet.name);
  return { tabs, land, shownNames, activeSheetIndex, editableData };
}

describe("useSheetTabs", () => {
  it("refuses a second edit while the first is saving, then takes it", async () => {
    const { tabs, land, shownNames } = harness(["A", "B"]);
    assert.equal(tabs.renameSheet(0, "Q1"), null);
    assert.equal(tabs.saving.value, true);
    assert.match(String(tabs.renameSheet(1, "Q2")), /still being saved/);
    assert.match(String(tabs.deleteSheet(1)), /still being saved/);
    await land();
    assert.deepEqual(shownNames(), ["Q1", "B"]);
    assert.equal(tabs.saving.value, false);
    const adding = tabs.addSheet();
    await land();
    await adding;
    assert.deepEqual(shownNames(), ["Q1", "Sheet1", "B"]);
  });

  it("makes the new sheet active once it is saved, and follows the active sheet through a move and a delete", async () => {
    const { tabs, land, activeSheetIndex, editableData } = harness(["A", "B", "C"]);
    const adding = tabs.addSheet();
    assert.equal(activeSheetIndex.value, 0);
    assert.match(editableData.value, /Sheet1/);
    await land();
    await adding;
    assert.equal(activeSheetIndex.value, 1);
    const moving = tabs.moveSheet(1, 3);
    await land();
    await moving;
    assert.equal(activeSheetIndex.value, 3);
    tabs.deleteSheet(0);
    await land();
    assert.equal(activeSheetIndex.value, 2);
  });

  it("answers why a rename is refused and saves nothing", () => {
    const { tabs } = harness(["A", "B"]);
    assert.equal(tabs.renameSheet(0, "b"), '"b" is already the name of a sheet ("B"; names are compared without case)');
    assert.equal(tabs.saving.value, false);
  });
});
