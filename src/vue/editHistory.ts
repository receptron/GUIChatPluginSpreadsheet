// The undo and redo stacks of a card's edits. Each edit is the list of cells it changed (cellChanges.ts), or the layout fields
// it changed (layoutChanges.ts), as a dragged column width does.

import type { SpreadsheetSheet } from "../core/types";
import { cellChanges, type CellChange } from "./cellChanges";
import { layoutChanges, type LayoutChange } from "./layoutChanges";

/** An edit to the sheets' layout fields alone. */
export interface LayoutEdit {
  layout: readonly LayoutChange[];
}

export type Edit = readonly CellChange[] | LayoutEdit;

export const isLayoutEdit = (edit: Edit): edit is LayoutEdit => "layout" in edit;

const changeCount = (edit: Edit): number => (isLayoutEdit(edit) ? edit.layout.length : edit.length);

/** The first sheet an edit changed, by position; undefined when it changed none. */
export const editedSheet = (edit: Edit): number | undefined => (isLayoutEdit(edit) ? edit.layout[0]?.sheet : edit[0]?.sheet);

/** The edit from `before` to `after`: its cells, or else its layout fields; null when it changed something else too. */
export function editBetween(before: readonly SpreadsheetSheet[], after: readonly SpreadsheetSheet[]): Edit | null {
  const cells = cellChanges(before, after);
  if (cells !== null) return cells;
  const layout = layoutChanges(before, after);
  return layout === null ? null : { layout };
}

export interface EditHistory {
  /** Edits that can be undone, the latest last. */
  done: readonly Edit[];
  /** Edits undone that can be redone, the next to redo last. */
  undone: readonly Edit[];
}

export const EMPTY_HISTORY: EditHistory = { done: [], undone: [] };

/** How many edits are kept to undo; the oldest is dropped past it. */
export const MAX_UNDO_EDITS = 100;

/** `history` after `edit` was made: it can be undone, and what was undone can no longer be redone.
 *  An edit that changed nothing leaves the history as it was. */
export function withEdit(history: EditHistory, edit: Edit, limit: number = MAX_UNDO_EDITS): EditHistory {
  if (changeCount(edit) === 0) return history;
  return { done: [...history.done, edit].slice(-limit), undone: [] };
}

/** One step through the history: the edit to take back (undo) or make again (redo), and the history after it. */
export interface HistoryStep {
  edit: Edit;
  history: EditHistory;
}

/** The latest edit to undo, or null when there is none. */
export function undoStep(history: EditHistory): HistoryStep | null {
  const edit = history.done.at(-1);
  return edit ? { edit, history: { done: history.done.slice(0, -1), undone: [...history.undone, edit] } } : null;
}

/** The latest undone edit to redo, or null when there is none. */
export function redoStep(history: EditHistory): HistoryStep | null {
  const edit = history.undone.at(-1);
  return edit ? { edit, history: { done: [...history.done, edit], undone: history.undone.slice(0, -1) } } : null;
}
