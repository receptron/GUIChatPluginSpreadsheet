// The View's workbook: loading it (inline, or from a file through the host), saving edits back to the
// file, following the file for changes made elsewhere, and the user's choice when a save is refused.

import { computed, ref, toRaw, type Ref } from "vue";
import type { BrowserPluginRuntime, ToolResult } from "gui-chat-protocol/vue";
import type { SpreadsheetToolData, SpreadsheetSheet } from "../core/types";
import { isSpreadsheetArtifactPath } from "../core/paths";
import { readLoadReply, readSaveReply, type LoadedWorkbook, type SaveReply } from "../core/dispatchReplies";
import { errorMessage as formatErrorMessage } from "agentcalc/internal/guards";
import type { Messages } from "../lang/messages";
import { createSheetSession, type LoadOutcome } from "./sheetSession";
import { fileChangeAction } from "./fileFollow";

/** What the workbook is loaded from and saved to, and what of the View's a change in it touches. */
export interface SheetFileSources {
  /** Absent outside a host that provides the gui-chat-protocol runtime; only inline workbooks load then. */
  runtime: BrowserPluginRuntime | undefined;
  selectedResult: () => ToolResult<SpreadsheetToolData>;
  messages: Ref<Messages>;
  activeSheetIndex: Ref<number>;
  /** Closes the cell editor if it is open; answers whether it was. */
  closeCellEditor: () => boolean;
  /** Runs when the file's sheets replace what is shown, so edits made over the old ones are not undone over them. */
  onFileReplaced: () => void;
  emitUpdate: (result: ToolResult<SpreadsheetToolData>) => void;
}

/** A save the file refused because it changed since this View read it: the user's sheets,
 *  and the file's as they are now, until the user picks one. */
interface SaveConflict {
  path: string;
  mine: SpreadsheetSheet[];
  theirs: SpreadsheetSheet[];
  version: string;
}

export function useSheetFile({ runtime, selectedResult, messages: t, activeSheetIndex, closeCellEditor, onFileReplaced, emitUpdate }: SheetFileSources) {
  const loading = ref(false);
  const errorMessage = ref("");
  const resolvedSheets = ref<SpreadsheetSheet[]>([]);
  const editableData = ref(JSON.stringify(resolvedSheets.value || [], null, 2));

  const readDispatchedSheets = (raw: unknown): LoadedWorkbook => {
    const loaded = readLoadReply(raw);
    if (!loaded) throw new Error(t.value.dataMustBeArray);
    return loaded;
  };

  const readDispatchedSave = (raw: unknown): SaveReply => {
    const reply = readSaveReply(raw);
    if (!reply) throw new Error(t.value.dataMustBeArray);
    return reply;
  };

  const session = createSheetSession(
    runtime
      ? {
          loadFromHost: (path) => runtime.dispatch({ kind: "loadSpreadsheet", path }, readDispatchedSheets),
          saveToHost: (path, sheets, baseVersion) =>
            runtime.dispatch(
              baseVersion === undefined ? { kind: "saveSpreadsheet", path, sheets } : { kind: "saveSpreadsheet", path, sheets, baseVersion },
              readDispatchedSave,
            ),
        }
      : null,
  );

  function loadErrorText(outcome: LoadOutcome): string {
    if (outcome.kind === "notSheets") return t.value.dataMustBeArray;
    if (outcome.kind === "noHost") return t.value.loadFailed(outcome.path);
    if (outcome.kind === "loadFailed") return t.value.loadFailed(formatErrorMessage(outcome.error, t.value.unknownError));
    return "";
  }

  /** Load the selected result's workbook. A load overtaken by a newer one
   *  (the result changed while it was in flight) leaves the state alone. */
  async function fetchSheets(resetActiveSheet: boolean): Promise<void> {
    // Clear any stale error from a previous result first, otherwise switching
    // from a failed file-backed load to an inline result leaves the error up.
    errorMessage.value = "";
    loading.value = isSpreadsheetArtifactPath(selectedResult().data?.sheets);
    const raw = selectedResult().data?.sheets;
    const outcome = await session.load(raw);
    if (!outcome) return;
    loading.value = false;
    if (outcome.kind === "sheets" && isSpreadsheetArtifactPath(raw)) session.adopt(raw, outcome.version);
    resolvedSheets.value = outcome.kind === "sheets" ? outcome.sheets : [];
    errorMessage.value = loadErrorText(outcome);
    editableData.value = JSON.stringify(resolvedSheets.value, null, 2);
    if (resetActiveSheet) activeSheetIndex.value = 0;
  }

  const fileChangedNotice = ref("");
  const saveConflict = ref<SaveConflict | null>(null);

  // Check if spreadsheet data has been modified
  const hasChanges = computed(() => {
    try {
      const currentData = JSON.stringify(resolvedSheets.value || [], null, 2);
      return editableData.value !== currentData;
    } catch {
      return false;
    }
  });

  /** Read the workbook again after the host said it changed on disk — an agent, or
   *  another View, wrote it. Without this, this View kept the old sheets, and its
   *  next edit saved them over the newer file. */
  async function refreshFromFile(path: string): Promise<void> {
    const outcome = await session.load(path);
    if (outcome?.kind !== "sheets" || selectedResult().data?.sheets !== path) return;
    // While the user is choosing, a newer file replaces the one they would take.
    const conflict = saveConflict.value;
    if (conflict && outcome.version !== undefined) {
      saveConflict.value = { ...conflict, theirs: outcome.sheets, version: outcome.version };
      return;
    }
    const action = fileChangeAction(outcome.sheets, resolvedSheets.value, hasChanges.value, savesInFlight);
    if (action === "same") return;
    if (action === "hold") {
      fileChangedNotice.value = t.value.fileChangedElsewhere;
      return;
    }
    session.adopt(path, outcome.version);
    showFileSheets(outcome.sheets);
    // An open cell editor holds the old cell; its Update would write that over the
    // change. It is closed, and the user told why, rather than left pointing at it.
    const editorWasOpen = closeCellEditor();
    fileChangedNotice.value = editorWasOpen ? t.value.cellEditorClosedByChange : "";
  }

  /** The sheets of saves sent but not yet finished, so their own file notification
   *  is recognised as this View's echo. */
  const savesInFlight: SpreadsheetSheet[][] = [];

  const fileSubscription: { stop: (() => void) | null } = { stop: null };

  function stopFollowingFile(): void {
    fileSubscription.stop?.();
    fileSubscription.stop = null;
  }

  /** Subscribe to the workbook's file channel, replacing any earlier subscription. */
  function followFile(raw: unknown): void {
    stopFollowingFile();
    fileChangedNotice.value = "";
    saveConflict.value = null;
    if (!runtime || !isSpreadsheetArtifactPath(raw)) return;
    fileSubscription.stop = runtime.pubsub.subscribe(`file:${raw}`, () => void refreshFromFile(raw));
  }

  /** Persist edited sheets to disk when file-backed, and emit updateResult. */
  async function persistSheets(sheets: SpreadsheetSheet[]): Promise<void> {
    const raw = selectedResult().data?.sheets;
    const filePath = isSpreadsheetArtifactPath(raw) ? raw : null;
    if (filePath) {
      savesInFlight.push(sheets);
      try {
        const reply = await session.save(filePath, sheets);
        if (reply.kind === "conflict") {
          if (selectedResult().data?.sheets === raw) saveConflict.value = { path: filePath, mine: sheets, theirs: reply.sheets, version: reply.version };
          return;
        }
      } catch (error) {
        errorMessage.value = t.value.saveFailed(formatErrorMessage(error, t.value.unknownError));
        return;
      } finally {
        savesInFlight.splice(savesInFlight.indexOf(sheets), 1);
      }
      // The file is saved either way; only the result still on screen may take the edit.
      if (selectedResult().data?.sheets !== raw) return;
      // What is saved is what is shown now, so a notice about an earlier version is stale.
      fileChangedNotice.value = "";
      saveConflict.value = null;
    }

    resolvedSheets.value = sheets;
    if (!filePath) emitted.sheets = sheets;

    const updatedResult: ToolResult<SpreadsheetToolData> = {
      ...selectedResult(),
      data: {
        ...selectedResult().data,
        sheets: filePath ?? sheets,
      },
    };
    emitUpdate(updatedResult);
  }

  /** The sheets as this View last sent or showed them: the latest save still in flight, else the ones shown. */
  const latestSheets = (): SpreadsheetSheet[] => savesInFlight.at(-1) ?? resolvedSheets.value;

  /** The inline sheets this View last handed to its host, so the result coming back holding them is
   *  known as this View's own edit, not another workbook to load from its first sheet. */
  const emitted: { sheets: SpreadsheetSheet[] | null } = { sheets: null };

  /** Whether `raw` is the result's sheets as this View last emitted them, coming back once; if so, the
   *  source editor is brought level with them, as loading them again would. Any result that comes
   *  next, this one shown again included, is loaded. */
  function adoptOwnUpdate(raw: unknown): boolean {
    const own = Array.isArray(raw) && emitted.sheets !== null && toRaw(raw) === emitted.sheets;
    emitted.sheets = null;
    if (own) editableData.value = JSON.stringify(resolvedSheets.value, null, 2);
    return own;
  }

  /** Show the file's sheets, dropping what the editors hold. */
  function showFileSheets(sheets: SpreadsheetSheet[]): void {
    resolvedSheets.value = sheets;
    editableData.value = JSON.stringify(sheets, null, 2);
    onFileReplaced();
  }

  /** Keep the file as it is now; the user's refused edit is dropped. */
  function useFileVersion(): void {
    const conflict = saveConflict.value;
    if (!conflict) return;
    saveConflict.value = null;
    session.adopt(conflict.path, conflict.version);
    showFileSheets(conflict.theirs);
    closeCellEditor();
    fileChangedNotice.value = "";
  }

  /** Write the user's edit over the file as it is now. If the file changes yet again
   *  before this lands, the save is refused again and the user asked again. */
  async function overwriteWithMine(): Promise<void> {
    const conflict = saveConflict.value;
    if (!conflict) return;
    saveConflict.value = null;
    session.adopt(conflict.path, conflict.version);
    await persistSheets(conflict.mine);
  }

  return {
    loading,
    errorMessage,
    resolvedSheets,
    editableData,
    hasChanges,
    fileChangedNotice,
    saveConflict,
    fetchSheets,
    followFile,
    stopFollowingFile,
    persistSheets,
    latestSheets,
    adoptOwnUpdate,
    useFileVersion,
    overwriteWithMine,
  };
}
