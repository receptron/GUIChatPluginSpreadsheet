// Undo and redo wired as the View wires them: the cell editor's save records an edit, and each step is
// saved through useSheetFile to a fake host that keeps the file and its version, as the real one does.

import { describe, expect, it } from "vitest";
import { ref } from "vue";
import type { BrowserPluginRuntime, SubscribeOptions, ToolResult } from "gui-chat-protocol/vue";
import { useSheetFile } from "../../src/vue/useSheetFile";
import { useEditHistory } from "../../src/vue/useEditHistory";
import { useMiniEditor } from "../../src/vue/useMiniEditor";
import { gridSizeOf } from "../../src/vue/editableCell";
import { calculateSheet } from "../../src/engine";
import { toEngineSheet } from "../../src/core/engineSheets";
import { isRecord } from "../../src/engine/guards";
import en from "../../src/lang/en";
import type { SpreadsheetSheet, SpreadsheetToolData } from "../../src/core/types";

const PATH = "artifacts/spreadsheets/book.json";
const original = (): SpreadsheetSheet[] => [{ name: "S", data: [[{ v: "agent" }, { v: 2 }]] }];
const agents = (): SpreadsheetSheet[] => [{ name: "S", data: [[{ v: "newer" }, { v: 3 }]] }];
const cellA1 = (sheets: SpreadsheetSheet[]): unknown => sheets[0]?.data[0]?.[0];

function fakeHost(sheets: SpreadsheetSheet[]) {
  const file = { sheets, version: 1 };
  const listeners = new Map<string, () => void>();

  const answer = (args: object): unknown => {
    if (!isRecord(args) || args["kind"] === "loadSpreadsheet") return { data: { sheets: file.sheets, version: String(file.version) } };
    if (args["baseVersion"] !== undefined && args["baseVersion"] !== String(file.version)) {
      return { data: { conflict: true, sheets: file.sheets, version: String(file.version) } };
    }
    file.sheets = JSON.parse(JSON.stringify(args["sheets"]));
    file.version += 1;
    return { data: { sheets: PATH, version: String(file.version) } };
  };
  function dispatch(args: object): Promise<unknown>;
  function dispatch<T>(args: object, parse: (raw: unknown) => T): Promise<T>;
  async function dispatch<T>(args: object, parse?: (raw: unknown) => T): Promise<unknown> {
    const raw = answer(args);
    return parse ? parse(raw) : raw;
  }
  function subscribe(eventName: string, handler: (payload: unknown) => void): () => void;
  function subscribe<T>(eventName: string, opts: SubscribeOptions<T>, handler: (payload: T) => void): () => void;
  function subscribe(eventName: string, handler: unknown): () => void {
    if (typeof handler === "function") listeners.set(eventName, () => handler(null));
    return () => listeners.delete(eventName);
  }
  const runtime: BrowserPluginRuntime = {
    pubsub: { subscribe },
    locale: ref("en"),
    log: { debug: () => undefined, info: () => undefined, warn: () => undefined, error: () => undefined },
    openUrl: () => undefined,
    dispatch,
  };
  /** An agent's write: the file changes, and the host tells the View only when `announce` is set. */
  const agentWrites = (next: SpreadsheetSheet[], announce: boolean) => {
    file.sheets = next;
    file.version += 1;
    if (announce) listeners.get(`file:${PATH}`)?.();
  };
  return { file, runtime, agentWrites };
}

// As the View draws it: the calculated sheet, spilled tables included.
const drawnGridOf = (sheets: SpreadsheetSheet[], index: number) => {
  const engineSheets = sheets.map(toEngineSheet);
  const shown = engineSheets[index];
  return gridSizeOf(shown ? calculateSheet(shown, engineSheets, { skipFormatting: true }).data : []);
};

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

async function openCard(sheets: SpreadsheetSheet[]) {
  const host = fakeHost(sheets);
  const result: ToolResult<SpreadsheetToolData> = { toolName: "presentSpreadsheet", uuid: "u", message: "", data: { sheets: PATH } };
  const activeSheetIndex = ref(0);
  const card = useSheetFile({
    runtime: host.runtime,
    selectedResult: () => result,
    messages: ref(en),
    activeSheetIndex,
    closeCellEditor: () => false,
    onFileReplaced: () => history.clear(),
    emitUpdate: () => undefined,
  });
  const history = useEditHistory({ editableData: card.editableData, persistSheets: card.persistSheets, afterStep: () => undefined });
  const editor = useMiniEditor({
    editableData: card.editableData,
    activeSheetIndex,
    persistSheets: card.persistSheets,
    recordEdit: history.record,
    drawnGrid: () => drawnGridOf(card.resolvedSheets.value, activeSheetIndex.value),
  });
  await card.fetchSheets(false);
  card.followFile(PATH);
  const typeIntoA1 = (text: string) => {
    editor.openMiniEditor(0, 0);
    editor.miniEditorType.value = "string";
    editor.miniEditorValue.value = text;
    editor.saveMiniEditor();
  };
  /** The person's trial edit saved, then an agent's write, told to the View when `announce` is set. */
  const trialThenAgentWrite = async (announce: boolean) => {
    typeIntoA1("trial");
    await settle();
    host.agentWrites(agents(), announce);
  };
  return { host, card, history, editor, typeIntoA1, trialThenAgentWrite };
}

describe("undo and redo of the card's edits", () => {
  it("saves the original value back on undo, and the edit again on redo", async () => {
    const { host, history, typeIntoA1 } = await openCard(original());
    typeIntoA1("trial");
    await settle();
    expect(cellA1(host.file.sheets)).toEqual({ v: "trial" });
    expect(history.canUndo.value).toBe(true);

    await history.undo();
    expect(cellA1(host.file.sheets)).toEqual({ v: "agent" });
    expect(host.file.sheets).toEqual(original());
    expect(history.canUndo.value).toBe(false);
    expect(history.canRedo.value).toBe(true);

    await history.redo();
    expect(cellA1(host.file.sheets)).toEqual({ v: "trial" });
    expect(history.canRedo.value).toBe(false);
  });

  it("steps back through edits made and undone in quick succession", async () => {
    const { host, history, typeIntoA1 } = await openCard(original());
    typeIntoA1("one");
    typeIntoA1("two");
    void history.undo();
    void history.undo();
    await settle();
    expect(host.file.sheets).toEqual(original());
    expect(history.canRedo.value).toBe(true);
  });

  it("clears the history when an agent's write replaces the sheets shown", async () => {
    const { host, card, history, trialThenAgentWrite } = await openCard(original());
    await trialThenAgentWrite(true);
    await settle();
    expect(card.resolvedSheets.value).toEqual(agents());
    expect(history.canUndo.value).toBe(false);
    await history.undo();
    expect(host.file.sheets).toEqual(agents());
  });

  it("shows the conflict when an undo meets a newer file, and clears the history if the file is kept", async () => {
    const { host, card, history, trialThenAgentWrite } = await openCard(original());
    await trialThenAgentWrite(false);

    await history.undo();
    expect(host.file.sheets).toEqual(agents());
    expect(card.saveConflict.value?.mine).toEqual(original());
    expect(card.saveConflict.value?.theirs).toEqual(agents());

    card.useFileVersion();
    expect(card.resolvedSheets.value).toEqual(agents());
    expect(history.canUndo.value).toBe(false);
    expect(history.canRedo.value).toBe(false);
  });

  it("writes the undo over the newer file when the person keeps their own", async () => {
    const { host, card, history, trialThenAgentWrite } = await openCard(original());
    await trialThenAgentWrite(false);
    await history.undo();
    await card.overwriteWithMine();
    expect(host.file.sheets).toEqual(original());
  });

  it("records a JSON apply made while a cell save is in flight as its own edit only", async () => {
    const { host, card, history, typeIntoA1 } = await openCard(original());
    typeIntoA1("trial");
    // The JSON editor's apply, as View.vue records it, before the cell edit's save is answered.
    const applied: SpreadsheetSheet[] = [{ name: "S", data: [[{ v: "trial" }, { v: 20 }]] }];
    card.editableData.value = JSON.stringify(applied, null, 2);
    history.record(card.latestSheets(), applied);
    void card.persistSheets(applied);
    await settle();
    expect(host.file.sheets).toEqual(applied);
    await history.undo();
    expect(host.file.sheets).toEqual([{ name: "S", data: [[{ v: "trial" }, { v: 2 }]] }]);
    await history.undo();
    expect(host.file.sheets).toEqual(original());
  });

  it("records nothing to undo for a save that changed no cell", async () => {
    const { history, typeIntoA1 } = await openCard(original());
    typeIntoA1("agent");
    await settle();
    expect(history.canUndo.value).toBe(false);
  });
});

const shortRow = (): SpreadsheetSheet[] => [{ name: "S", data: [[{ v: "A" }], [{ v: "B" }, { v: "C" }]] }];

describe("the cell editor on a cell past the end of a short row", () => {
  it("opens the drawn cell as an empty one, and saves it padding only that row", async () => {
    const { host, editor } = await openCard(shortRow());
    editor.openMiniEditor(0, 1);
    expect(editor.miniEditorOpen.value).toBe(true);
    expect(editor.miniEditorCell.value).toEqual({ row: 0, col: 1 });
    expect(editor.miniEditorValue.value).toBe("");

    editor.miniEditorValue.value = "X";
    editor.saveMiniEditor();
    await settle();
    expect(host.file.sheets).toEqual([
      {
        name: "S",
        data: [
          [{ v: "A" }, { v: "X" }],
          [{ v: "B" }, { v: "C" }],
        ],
      },
    ]);
  });

  it("does not open outside the drawn grid", async () => {
    const { editor } = await openCard(shortRow());
    editor.openMiniEditor(0, 2);
    editor.openMiniEditor(2, 0);
    expect(editor.miniEditorOpen.value).toBe(false);
  });

  it("opens a cell a spilled table draws past the stored rows, and saves it there", async () => {
    const { host, editor } = await openCard([{ name: "S", data: [[{ v: "=SEQUENCE(3,3)" }]] }]);
    editor.openMiniEditor(2, 2);
    expect(editor.miniEditorCell.value).toEqual({ row: 2, col: 2 });
    expect(editor.miniEditorValue.value).toBe("");

    editor.miniEditorValue.value = "X";
    editor.saveMiniEditor();
    await settle();
    expect(host.file.sheets[0]?.data).toEqual([[{ v: "=SEQUENCE(3,3)" }], [], [null, null, { v: "X" }]]);
  });
});
