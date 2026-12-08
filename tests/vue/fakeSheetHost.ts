// A file-backed card as the View sets it up, against a fake host that keeps the file and its version as
// the real one does: a save on an older version is answered as a conflict.

import { ref } from "vue";
import type { BrowserPluginRuntime, SubscribeOptions, ToolResult } from "gui-chat-protocol/vue";
import { useSheetFile } from "../../src/vue/useSheetFile";
import { useEditHistory } from "../../src/vue/useEditHistory";
import { isRecord } from "../../src/engine/guards";
import en from "../../src/lang/en";
import type { SpreadsheetSheet, SpreadsheetToolData } from "../../src/core/types";

export const PATH = "artifacts/spreadsheets/book.json";

export function fakeHost(sheets: SpreadsheetSheet[]) {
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

export const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** The card's file, its undo history, and the shown sheet, loaded and following the file. */
export async function openFileCard(sheets: SpreadsheetSheet[]) {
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
  await card.fetchSheets(false);
  card.followFile(PATH);
  return { host, card, history, activeSheetIndex };
}
