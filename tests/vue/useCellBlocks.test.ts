// Paste and fill wired to undo as the View wires them: each block is recorded as one edit, which a step takes back whole.

import { afterEach, describe, expect, it, vi } from "vitest";
import { computed, ref } from "vue";
import { useCellBlocks } from "../../src/vue/useCellBlocks";
import { useEditHistory } from "../../src/vue/useEditHistory";
import type { CellRange } from "../../src/vue/selection";
import type { CellCoord } from "../../src/vue/sheetHeadings";
import { readSheets } from "../../src/core/sheetGuards";
import en from "../../src/lang/en";
import type { SpreadsheetSheet } from "../../src/core/types";

const startingSheets = (): SpreadsheetSheet[] => [
  {
    name: "S",
    data: [
      [{ v: 1 }, { v: "=A1*2" }],
      [{ v: 5 }, { v: 0 }],
      [{ v: 6 }, { v: 0 }],
    ],
  },
];

function cardWith(sheets: SpreadsheetSheet[], cell: CellCoord, range: CellRange | null) {
  const editableData = ref(JSON.stringify(sheets));
  const saved: SpreadsheetSheet[][] = [];
  const persistSheets = async (written: SpreadsheetSheet[]) => {
    saved.push(written);
  };
  const history = useEditHistory({ editableData, persistSheets, afterStep: () => undefined });
  const blocks = useCellBlocks({
    editableData,
    activeSheetIndex: ref(0),
    persistSheets,
    recordEdit: (before, after) => history.record(before, after),
    messages: ref(en),
    editingCell: ref(cell),
    selection: computed(() => range),
    hiddenRows: computed(() => new Set<number>()),
    dayFirst: computed(() => false),
    reopen: async () => undefined,
  });
  const column = (col: number): unknown[] => (readSheets(JSON.parse(editableData.value))?.[0]?.data ?? []).map((row) => row[col]);
  return { blocks, history, saved, column };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("useCellBlocks with undo", () => {
  it("records a fill down as one step that undo takes back whole and redo makes again", async () => {
    const card = cardWith(startingSheets(), { row: 0, col: 1 }, { top: 0, left: 1, bottom: 2, right: 1 });
    expect(card.blocks.fill("down")).toBe(true);
    expect(card.column(1)).toEqual([{ v: "=A1*2" }, { v: "=A2*2" }, { v: "=A3*2" }]);
    expect(card.history.canUndo.value).toBe(true);

    await card.history.undo();
    expect(card.column(1)).toEqual([{ v: "=A1*2" }, { v: 0 }, { v: 0 }]);
    expect(card.history.canUndo.value).toBe(false);

    await card.history.redo();
    expect(card.column(1)).toEqual([{ v: "=A1*2" }, { v: "=A2*2" }, { v: "=A3*2" }]);
  });

  it("records a paste inside the sheet as one step", async () => {
    const card = cardWith(startingSheets(), { row: 1, col: 0 }, null);
    expect(card.blocks.paste("7\t8\n9\t10")).toBe(true);
    expect(card.column(0)).toEqual([{ v: 1 }, { v: 7 }, { v: 9 }]);

    await card.history.undo();
    expect(card.column(0)).toEqual([{ v: 1 }, { v: 5 }, { v: 6 }]);
    expect(card.column(1)).toEqual([{ v: "=A1*2" }, { v: 0 }, { v: 0 }]);
  });

  it("pastes the clipboard's HTML table over its text, a number in the format it was shown in", () => {
    const card = cardWith(startingSheets(), { row: 1, col: 0 }, null);
    const html = `<table><tr><td x:num="0.125" style="mso-number-format:Percent">12.50%</td></tr></table>`;
    expect(card.blocks.paste("12.50%", html)).toBe(true);
    expect(card.column(0)).toEqual([{ v: 1 }, { v: 0.125, f: "0.00%" }, { v: 6 }]);
  });

  it("pastes the text when the HTML is not one table alone, and nothing for an empty clipboard", () => {
    const card = cardWith(startingSheets(), { row: 1, col: 0 }, null);
    expect(card.blocks.paste("7", "<p>7</p>")).toBe(true);
    expect(card.column(0)).toEqual([{ v: 1 }, { v: 7 }, { v: 6 }]);
    expect(card.blocks.paste("", "")).toBe(false);
  });

  it("undoes a paste that grows the sheet in one step, the rows it added taken back", async () => {
    const card = cardWith(startingSheets(), { row: 2, col: 0 }, null);
    expect(card.blocks.paste("1\n2")).toBe(true);
    expect(card.column(0)).toEqual([{ v: 1 }, { v: 5 }, { v: 1 }, { v: 2 }]);

    await card.history.undo();
    expect(card.column(0)).toEqual([{ v: 1 }, { v: 5 }, { v: 6 }]);
    expect(card.history.canUndo.value).toBe(false);

    await card.history.redo();
    expect(card.column(0)).toEqual([{ v: 1 }, { v: 5 }, { v: 1 }, { v: 2 }]);
  });

  it("pastes from a drawn cell past the end of a short row, the row filled out to it", () => {
    const sheets: SpreadsheetSheet[] = [{ name: "S", data: [[{ v: 1 }, { v: 2 }, { v: 3 }], [{ v: 4 }]] }];
    const card = cardWith(sheets, { row: 1, col: 2 }, null);
    expect(card.blocks.paste("x")).toBe(true);
    expect(card.column(2)).toEqual([{ v: 3 }, { v: "x" }]);
    expect(card.column(1)).toEqual([{ v: 2 }, null]);
  });

  it("refuses a whole paste or fill that would write a cell a protected sheet locks, and writes one that stays in its unlocked cells", () => {
    const alerted = vi.fn();
    vi.stubGlobal("alert", alerted);
    const sheets: SpreadsheetSheet[] = [{ ...startingSheets()[0], name: "S", protection: { unlocked: ["B2:B3"] } }];
    const pasted = cardWith(sheets, { row: 1, col: 0 }, null);
    expect(pasted.blocks.paste("7\t8")).toBe(true);
    expect(alerted).toHaveBeenCalledWith(en.lockedBlock);
    expect(pasted.saved).toHaveLength(0);
    expect(pasted.column(1)).toEqual([{ v: "=A1*2" }, { v: 0 }, { v: 0 }]);
    expect(pasted.history.canUndo.value).toBe(false);

    const filled = cardWith(sheets, { row: 0, col: 1 }, { top: 0, left: 1, bottom: 2, right: 1 });
    expect(filled.blocks.fill("down")).toBe(true);
    expect(filled.column(1)).toEqual([{ v: "=A1*2" }, { v: "=A2*2" }, { v: "=A3*2" }]);
    expect(alerted).toHaveBeenCalledTimes(1);
  });

  it("records nothing for a block that writes nothing", () => {
    const card = cardWith(startingSheets(), { row: 0, col: 0 }, null);
    expect(card.blocks.fill("down")).toBe(false);
    expect(card.saved).toHaveLength(0);
    expect(card.history.canUndo.value).toBe(false);
  });
});
