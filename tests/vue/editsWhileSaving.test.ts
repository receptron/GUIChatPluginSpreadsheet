// A tab or pivot change made while a cell edit is still saving (#1278), wired as the View wires them and saved
// through useSheetFile to the fake host: the change starts from the sheets last sent, so the cell edit is kept.

import { assert, describe, expect, it } from "vitest";
import { useMiniEditor } from "../../src/vue/useMiniEditor";
import { usePivotEditor } from "../../src/vue/usePivotEditor";
import { useSheetTabs } from "../../src/vue/useSheetTabs";
import { withFieldMoved } from "../../src/vue/pivotFieldMoves";
import type { SpreadsheetSheet } from "../../src/core/types";
import { openFileCard, settle } from "./fakeSheetHost";

const PIVOT = { source: "A1:B3", at: "E1", rows: ["Region"], values: ["Sales"] };
const book = (): SpreadsheetSheet[] => [
  {
    name: "S",
    data: [
      [{ v: "Region" }, { v: "Sales" }, { v: "" }],
      [{ v: "East" }, { v: 1 }, { v: "" }],
      [{ v: "West" }, { v: 2 }, { v: "" }],
    ],
    pivots: [PIVOT],
  },
];
const cellC1 = (sheets: SpreadsheetSheet[]): unknown => sheets[0]?.data[0]?.[2];
const addSales = (entry: Record<string, unknown>) => withFieldMoved(entry, { field: "Sales", from: "list", index: -1, to: "values" });

async function openCard() {
  const { host, card, history, activeSheetIndex } = await openFileCard(book());
  const shared = { activeSheetIndex, editableData: card.editableData, persistSheets: card.persistSheets };
  const cells = useMiniEditor({ ...shared, recordEdit: history.record, drawnGrid: () => ({ rows: 3, cols: 3 }) });
  const tabs = useSheetTabs({ ...shared, resolvedSheets: card.resolvedSheets, latestSheets: card.latestSheets, beforeChange: () => undefined });
  const pivots = usePivotEditor({ ...shared, resolvedSheets: card.resolvedSheets, latestSheets: card.latestSheets, beforeSave: () => undefined });
  const shown = pivots.pivots.value[0];
  if (shown === undefined) throw new Error("the pivot is not shown");
  pivots.toggle(shown);
  /** Types into C1 and saves; the save is still in flight until the caller settles. */
  const typeIntoC1 = (text: string) => {
    cells.openMiniEditor(0, 2);
    cells.miniEditorType.value = "string";
    cells.miniEditorValue.value = text;
    cells.saveMiniEditor();
  };
  return { host, card, tabs, pivots, typeIntoC1 };
}

describe("a change made while a cell edit is still saving", () => {
  it("keeps the cell edit under a pivot change", async () => {
    const { host, pivots, typeIntoC1 } = await openCard();
    typeIntoC1("note");
    await pivots.apply(addSales);
    await settle();
    expect(cellC1(host.file.sheets)).toEqual({ v: "note" });
    const written = host.file.sheets[0]?.pivots;
    assert(Array.isArray(written), "the pivots stay a list");
    expect(written[0]).toMatchObject({ values: [{ field: "Sales" }, { field: "Sales" }] });
  });
  it("keeps the cell edit under a tab rename and a tab added", async () => {
    const { host, tabs, typeIntoC1 } = await openCard();
    typeIntoC1("note");
    expect(tabs.renameSheet(0, "Renamed")).toBeNull();
    await settle();
    expect(cellC1(host.file.sheets)).toEqual({ v: "note" });
    expect(host.file.sheets.map((sheet) => sheet.name)).toEqual(["Renamed"]);
    typeIntoC1("again");
    await tabs.addSheet();
    await settle();
    expect(cellC1(host.file.sheets)).toEqual({ v: "again" });
    expect(host.file.sheets).toHaveLength(2);
  });
  it("refuses a pivot change when a save in flight took the pivot out, rather than putting it back", async () => {
    const { host, card, pivots } = await openCard();
    const withoutPivot = book().map((sheet) => Object.assign({}, sheet, { pivots: [] }));
    void card.persistSheets(withoutPivot);
    await pivots.apply(addSales);
    await settle();
    expect(pivots.refusal.value).toMatch(/changed while the last edit was saving/);
    expect(host.file.sheets[0]?.pivots).toEqual([]);
  });
  it("makes the change as before once the cell edit's save has landed", async () => {
    const { host, pivots, typeIntoC1 } = await openCard();
    typeIntoC1("note");
    await settle();
    await pivots.apply(addSales);
    expect(cellC1(host.file.sheets)).toEqual({ v: "note" });
    expect(pivots.refusal.value).toBe("");
  });
});
