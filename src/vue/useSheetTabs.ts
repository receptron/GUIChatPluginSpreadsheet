// The edits that change the workbook's shape: the tab bar's (a sheet added, renamed, deleted or moved,
// core/sheetEdit.ts) and the headings' (rows or columns inserted or deleted, core/axisEdit.ts), saved as any edit
// is, with the active tab following its sheet whenever those sheets are shown, at once or after a save
// conflict is resolved with "overwrite mine". A save the file refuses leaves the tabs as they were.
// One edit at a time: an edit made while the last one is still saving would start from the sheets as
// they were before it, and its save would undo it. An edit starts from the sheets last sent, so a cell
// edit still saving is kept; while a save still in flight changes which sheets the tabs name, it waits.

import { ref, toRaw, watch, type Ref } from "vue";
import type { SpreadsheetSheet } from "../core/types";
import { withSheetAdded, withSheetDeleted, withSheetMoved, withSheetRenamed } from "../core/sheetEdit";
import { withAxisChange } from "../core/axisEdit";
import type { SheetAxisChange } from "agentcalc/internal/referenceShift";
import { activeAfterDelete, activeAfterMove } from "./sheetTabIndex";
import { tabEditBase } from "./tabEditBase";

const STILL_SAVING = "the last change to the sheets is still being saved; try again in a moment";

export interface SheetTabSources {
  resolvedSheets: Ref<SpreadsheetSheet[]>;
  activeSheetIndex: Ref<number>;
  editableData: Ref<string>;
  persistSheets: (sheets: SpreadsheetSheet[]) => Promise<void>;
  /** The sheets as last sent: the latest save still in flight, else the ones shown. */
  latestSheets: () => SpreadsheetSheet[];
  /** Runs before an edit: closes the cell editor and drops what the View keyed by sheet position. */
  beforeChange: () => void;
}

export function useSheetTabs({ resolvedSheets, activeSheetIndex, editableData, persistSheets, latestSheets, beforeChange }: SheetTabSources) {
  const saving = ref(false);
  const editBase = (): SpreadsheetSheet[] | null => (saving.value ? null : tabEditBase(latestSheets(), resolvedSheets.value));
  /** The last edit's sheets and the tab to make active once they are what the View shows. */
  const pending: { sheets: SpreadsheetSheet[] | null; active: number } = { sheets: null, active: 0 };

  watch(
    resolvedSheets,
    (shown) => {
      if (pending.sheets === null || toRaw(shown) !== pending.sheets) return;
      activeSheetIndex.value = pending.active;
      pending.sheets = null;
    },
    { flush: "sync" },
  );

  /** Save `sheets`, making `active` the active tab once they are shown. */
  async function commit(sheets: SpreadsheetSheet[], active: number): Promise<void> {
    beforeChange();
    saving.value = true;
    Object.assign(pending, { sheets, active });
    editableData.value = JSON.stringify(sheets, null, 2);
    try {
      await persistSheets(sheets);
    } finally {
      saving.value = false;
    }
  }

  async function addSheet(): Promise<void> {
    const base = editBase();
    if (base === null) return;
    const added = withSheetAdded(base, activeSheetIndex.value);
    await commit(added.sheets, added.index);
  }

  /** Rename the sheet at `index`; answers why not when the name is refused. */
  function renameSheet(index: number, name: string): string | null {
    const base = editBase();
    if (base === null) return STILL_SAVING;
    const renamed = withSheetRenamed(base, index, name);
    if (typeof renamed === "string") return renamed;
    if (name !== base[index]?.name) void commit(renamed, activeSheetIndex.value);
    return null;
  }

  /** Delete the sheet at `index`; answers why not when it is the last one. */
  function deleteSheet(index: number): string | null {
    const base = editBase();
    if (base === null) return STILL_SAVING;
    const remaining = withSheetDeleted(base, index);
    if (typeof remaining === "string") return remaining;
    void commit(remaining, activeAfterDelete(activeSheetIndex.value, index, remaining.length));
    return null;
  }

  async function moveSheet(from: number, to: number): Promise<void> {
    const base = editBase();
    if (from === to || base === null) return;
    await commit(withSheetMoved(base, from, to), activeAfterMove(activeSheetIndex.value, from, to));
  }

  /** Insert or delete rows or columns, every reference following; answers why not when the change is refused. */
  function changeRowsOrColumns(change: SheetAxisChange): string | null {
    const base = editBase();
    if (base === null) return STILL_SAVING;
    const changed = withAxisChange(base, change);
    if (typeof changed === "string") return changed;
    void commit(changed, activeSheetIndex.value);
    return null;
  }

  return { saving, addSheet, renameSheet, deleteSheet, moveSheet, changeRowsOrColumns };
}
