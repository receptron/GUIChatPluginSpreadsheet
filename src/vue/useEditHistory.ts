// A card's undo and redo: each edit saved from the card is recorded, and a step writes its cells back
// through the same save as an edit, so the host checks it against the file's version like any other.

import { computed, shallowRef, type Ref } from "vue";
import type { SpreadsheetSheet } from "../core/types";
import { readSheets } from "../core/sheetGuards";
import { withCellChanges } from "./cellChanges";
import type { ChangeSide } from "./sheetChanges";
import { touchesLockedCell } from "./lockedChanges";
import { withLayoutChanges } from "./layoutChanges";
import { EMPTY_HISTORY, editBetween, isLayoutEdit, redoStep, undoStep, withEdit, type Edit, type HistoryStep, type EditHistory } from "./editHistory";

export interface EditHistorySources {
  /** The sheets as the editors hold them: updated at once on a save, before the host answers. */
  editableData: Ref<string>;
  persistSheets: (sheets: SpreadsheetSheet[]) => Promise<void>;
  /** Runs after a step was written, with the edit it stepped over. */
  afterStep: (edit: Edit) => void;
}

/** The sheets the editors hold, or null when their text is not a workbook. */
export function heldSheets(editableData: string): SpreadsheetSheet[] | null {
  try {
    return readSheets(JSON.parse(editableData));
  } catch {
    return null;
  }
}

/** `held` with `edit` written to its `side`; null when it cannot be: a step never writes a locked cell, or over a change it did
 *  not make. */
function steppedSheets(held: readonly SpreadsheetSheet[], edit: Edit, side: ChangeSide): SpreadsheetSheet[] | null {
  if (isLayoutEdit(edit)) return withLayoutChanges(held, edit.layout, side);
  return touchesLockedCell(held, edit) ? null : withCellChanges(held, edit, side);
}

export function useEditHistory({ editableData, persistSheets, afterStep }: EditHistorySources) {
  const history = shallowRef<EditHistory>(EMPTY_HISTORY);
  const canUndo = computed(() => history.value.done.length > 0);
  const canRedo = computed(() => history.value.undone.length > 0);

  const clear = () => {
    history.value = EMPTY_HISTORY;
  };

  /** Records the edit from `before` to `after`: its cells, or its layout fields alone. One that changed the workbook's shape
   *  other than by adding rows and cells past the end, or whose sheets could not be read, cannot be undone, and clears the history. */
  function record(before: readonly SpreadsheetSheet[] | null, after: readonly SpreadsheetSheet[] | null): void {
    const edit = before && after ? editBetween(before, after) : null;
    history.value = edit === null ? EMPTY_HISTORY : withEdit(history.value, edit);
  }

  /** Records an edit made over the sheets the editors hold, puts it in them and saves it. */
  async function saveEdit(before: readonly SpreadsheetSheet[], after: SpreadsheetSheet[]): Promise<void> {
    record(before, after);
    editableData.value = JSON.stringify(after, null, 2);
    await persistSheets(after);
  }

  async function step(next: HistoryStep | null, side: ChangeSide): Promise<void> {
    const held = heldSheets(editableData.value);
    if (!next || !held) return;
    const sheets = steppedSheets(held, next.edit, side);
    // The sheets no longer hold what the edit left there, or were protected since: the history does not fit them any more.
    if (!sheets) return clear();
    history.value = next.history;
    editableData.value = JSON.stringify(sheets, null, 2);
    afterStep(next.edit);
    await persistSheets(sheets);
  }

  const undo = () => step(undoStep(history.value), "before");
  const redo = () => step(redoStep(history.value), "after");

  return { canUndo, canRedo, record, saveEdit, undo, redo, clear };
}
