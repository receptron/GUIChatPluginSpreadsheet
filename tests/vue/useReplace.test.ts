// Replace wired as the View wires it: the find box's matches, a replace saved through useSheetFile to a
// fake host (fakeSheetHost.ts), and undone through the edit history.

import { describe, expect, it } from "vitest";
import { computed, nextTick } from "vue";
import { useFind } from "../../src/vue/useFind";
import { useReplace } from "../../src/vue/useReplace";
import { storedValue } from "../../src/core/workbookCells";
import type { SpreadsheetSheet } from "../../src/core/types";
import { openFileCard, settle } from "./fakeSheetHost";

const original = (): SpreadsheetSheet[] => [
  {
    name: "S",
    data: [
      [{ v: "Apple" }, { v: "apple pie" }],
      [{ v: "=SUM(B3)" }, { v: 3 }],
      [{ v: "pear" }, { v: "=LEN(A1)" }],
    ],
  },
];

async function openCard(sheets: SpreadsheetSheet[]) {
  const { host, card, history, activeSheetIndex } = await openFileCard(sheets);
  const storedData = computed(() => card.resolvedSheets.value[activeSheetIndex.value]?.data ?? []);
  // The stored values stand in for the shown texts, which the calculation would give.
  const texts = computed(() => storedData.value.map((cells) => cells.map((cell) => String(storedValue(cell) ?? ""))));
  const find = useFind({ texts, storedData, hiddenRows: computed(() => new Set<number>()) });
  // As the View does while the replace bar is open: find by what cells store.
  find.inContents.value = true;
  const replace = useReplace({
    editableData: card.editableData,
    activeSheetIndex,
    query: find.query,
    options: find.options,
    matches: find.matches,
    current: find.current,
    goOnAfter: find.goOnAfter,
    saveEdit: history.saveEdit,
  });
  return { host, card, history, find, replace };
}

const values = (sheets: SpreadsheetSheet[]): unknown[][] => (sheets[0]?.data ?? []).map((cells) => cells.map(storedValue));

describe("replace in the find bar", () => {
  it("replaces every match, saves the file, and undoes in one step", async () => {
    const { host, history, find, replace } = await openCard(original());
    find.query.value = "apple";
    replace.replacement.value = "Plum";
    await replace.replaceAll();
    expect(values(host.file.sheets)).toEqual([
      ["Plum", "Plum pie"],
      ["=SUM(B3)", 3],
      ["pear", "=LEN(A1)"],
    ]);
    expect(replace.lastCount.value).toEqual({ replaced: 2, refused: 0, locked: 0 });

    await history.undo();
    expect(host.file.sheets).toEqual(original());
  });

  it("honours match case and entire cell", async () => {
    const { host, find, replace } = await openCard(original());
    find.query.value = "apple";
    find.wholeCell.value = true;
    replace.replacement.value = "Plum";
    await replace.replaceAll();
    expect(values(host.file.sheets)[0]).toEqual(["Plum", "apple pie"]);

    find.wholeCell.value = false;
    find.matchCase.value = true;
    await nextTick();
    await replace.replaceAll();
    expect(values(host.file.sheets)[0]).toEqual(["Plum", "Plum pie"]);
  });

  it("replaces in formulas and leaves a formula that would not read, counting it", async () => {
    const { host, find, replace } = await openCard(original());
    find.query.value = "(";
    replace.replacement.value = "";
    await replace.replaceAll();
    expect(values(host.file.sheets)).toEqual(values(original()));
    expect(replace.lastCount.value).toEqual({ replaced: 0, refused: 2, locked: 0 });

    find.query.value = "B3";
    replace.replacement.value = "B2";
    await replace.replaceAll();
    expect(values(host.file.sheets)[1]).toEqual(["=SUM(B2)", 3]);
  });

  it("replaces the current match, then goes on to the next", async () => {
    const { host, find, replace } = await openCard(original());
    find.query.value = "p";
    await nextTick();
    expect(find.current.value).toEqual({ row: 0, col: 0 });
    replace.replacement.value = "P";
    await replace.replaceCurrent();
    await settle();
    expect(values(host.file.sheets)[0]).toEqual(["APPle", "apple pie"]);
    // The replaced cell still matches, ignoring case; the find has gone on past it.
    expect(find.current.value).toEqual({ row: 0, col: 1 });
    await replace.replaceCurrent();
    await settle();
    expect(values(host.file.sheets)[0]).toEqual(["APPle", "aPPle Pie"]);
    expect(find.current.value).toEqual({ row: 2, col: 0 });
  });

  it("saves two replaces made before the first save is answered, each on the version the last one left", async () => {
    const { host, card, find, replace } = await openCard(original());
    find.query.value = "apple";
    replace.replacement.value = "Plum";
    await nextTick();
    const first = replace.replaceCurrent();
    const second = replace.replaceCurrent();
    await Promise.all([first, second]);
    expect(values(host.file.sheets)[0]).toEqual(["Plum", "Plum pie"]);
    expect(card.saveConflict.value).toBeNull();
  });

  it("does nothing without a match, and saves nothing when no cell changes", async () => {
    const { host, history, find, replace } = await openCard(original());
    await replace.replaceAll();
    await replace.replaceCurrent();
    find.query.value = "kiwi";
    await replace.replaceAll();
    expect(host.file.version).toBe(1);
    expect(history.canUndo.value).toBe(false);
  });
});
