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
  const landing: ((shown: boolean) => void)[] = [];
  const refused: SpreadsheetSheet[][] = [];
  const persistSheets = (sheets: SpreadsheetSheet[]): Promise<void> =>
    new Promise((resolve) =>
      landing.push((shown) => {
        if (shown) resolvedSheets.value = sheets;
        else refused.push(sheets);
        resolve();
      }),
    );
  const tabs = useSheetTabs({
    resolvedSheets,
    activeSheetIndex,
    editableData,
    persistSheets,
    latestSheets: () => resolvedSheets.value,
    beforeChange: () => undefined,
  });
  const settle = async (shown: boolean): Promise<void> => {
    landing.shift()?.(shown);
    await new Promise((resolve) => setImmediate(resolve));
  };
  const land = (): Promise<void> => settle(true);
  /** The save is refused as a conflict; `overwrite` later shows the refused sheets, as "overwrite mine" does. */
  const conflict = (): Promise<void> => settle(false);
  const overwrite = (): void => {
    resolvedSheets.value = refused.shift() ?? resolvedSheets.value;
  };
  const shownNames = (): string[] => resolvedSheets.value.map((sheet) => sheet.name);
  return { tabs, land, conflict, overwrite, shownNames, activeSheetIndex, editableData, resolvedSheets };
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

  it("keeps the active tab on its sheet when a conflicted move is saved later by overwriting", async () => {
    const { tabs, conflict, overwrite, shownNames, activeSheetIndex } = harness(["A", "B", "C"]);
    activeSheetIndex.value = 2;
    const moving = tabs.moveSheet(2, 0);
    await conflict();
    await moving;
    assert.deepEqual(shownNames(), ["A", "B", "C"]);
    assert.equal(activeSheetIndex.value, 2);
    overwrite();
    assert.deepEqual(shownNames(), ["C", "A", "B"]);
    assert.equal(activeSheetIndex.value, 0);
  });

  it("answers why a rename is refused and saves nothing", () => {
    const { tabs } = harness(["A", "B"]);
    assert.equal(tabs.renameSheet(0, "b"), '"b" is already the name of a sheet ("B"; names are compared without case)');
    assert.equal(tabs.saving.value, false);
  });

  it("inserts and deletes rows or columns, every reference following, one change at a time", async () => {
    const { tabs, land, resolvedSheets } = harness(["A", "B"]);
    resolvedSheets.value = [
      { name: "A", data: [[1], [2], ["=SUM(A1:A2)"]] },
      { name: "B", data: [["=A!A3"]] },
    ];
    assert.equal(tabs.changeRowsOrColumns({ sheet: "A", axis: "row", kind: "insert", at: 2, count: 1 }), null);
    assert.match(String(tabs.changeRowsOrColumns({ sheet: "A", axis: "row", kind: "delete", at: 1, count: 1 })), /still being saved/);
    await land();
    assert.deepEqual(resolvedSheets.value[0]?.data, [[1], [], [2], ["=SUM(A1:A3)"]]);
    assert.deepEqual(resolvedSheets.value[1]?.data, [["=A!A4"]]);
    assert.equal(tabs.changeRowsOrColumns({ sheet: "A", axis: "column", kind: "delete", at: 1, count: 1 }), null);
    await land();
    assert.deepEqual(resolvedSheets.value[1]?.data, [["=A!#REF!"]]);
  });

  it("answers why a change of rows or columns is refused and saves nothing", () => {
    const { tabs } = harness(["A"]);
    assert.match(String(tabs.changeRowsOrColumns({ sheet: "A", axis: "row", kind: "delete", at: 0, count: 1 })), /not on the sheet's grid/);
    assert.equal(tabs.saving.value, false);
  });
});
