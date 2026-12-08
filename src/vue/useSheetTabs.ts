// The tab bar's edits: a sheet added, renamed, deleted or moved (core/sheetEdit.ts), saved as any edit
// is, with the active tab following its sheet. A save the file refuses leaves the tabs as they were.

import { toRaw, type Ref } from "vue";
import type { SpreadsheetSheet } from "../core/types";
import { withSheetAdded, withSheetDeleted, withSheetMoved, withSheetRenamed } from "../core/sheetEdit";
import { activeAfterDelete, activeAfterMove } from "./sheetTabIndex";

export interface SheetTabSources {
  resolvedSheets: Ref<SpreadsheetSheet[]>;
  activeSheetIndex: Ref<number>;
  editableData: Ref<string>;
  persistSheets: (sheets: SpreadsheetSheet[]) => Promise<void>;
  /** Runs before an edit: closes the cell editor and drops what the View keyed by sheet position. */
  beforeChange: () => void;
}

export function useSheetTabs({ resolvedSheets, activeSheetIndex, editableData, persistSheets, beforeChange }: SheetTabSources) {
  /** Save `sheets` and, once they are what the View shows, make `active` the active tab. */
  async function commit(sheets: SpreadsheetSheet[], active: number): Promise<void> {
    beforeChange();
    editableData.value = JSON.stringify(sheets, null, 2);
    await persistSheets(sheets);
    if (toRaw(resolvedSheets.value) === sheets) activeSheetIndex.value = active;
  }

  function addSheet(): Promise<void> {
    const added = withSheetAdded(resolvedSheets.value, activeSheetIndex.value);
    return commit(added.sheets, added.index);
  }

  /** Rename the sheet at `index`; answers why not when the name is refused. */
  function renameSheet(index: number, name: string): string | null {
    const renamed = withSheetRenamed(resolvedSheets.value, index, name);
    if (typeof renamed === "string") return renamed;
    if (name !== resolvedSheets.value[index]?.name) void commit(renamed, activeSheetIndex.value);
    return null;
  }

  /** Delete the sheet at `index`; answers why not when it is the last one. */
  function deleteSheet(index: number): string | null {
    const remaining = withSheetDeleted(resolvedSheets.value, index);
    if (typeof remaining === "string") return remaining;
    void commit(remaining, activeAfterDelete(activeSheetIndex.value, index, remaining.length));
    return null;
  }

  async function moveSheet(from: number, to: number): Promise<void> {
    if (from === to) return;
    await commit(withSheetMoved(resolvedSheets.value, from, to), activeAfterMove(activeSheetIndex.value, from, to));
  }

  return { addSheet, renameSheet, deleteSheet, moveSheet };
}
