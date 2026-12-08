// The keys that step through a card's edit history, as Excel and Sheets take them on both systems.

export type HistoryDirection = "undo" | "redo";

/** The parts of a key event the shortcut reads. */
export interface ShortcutKeys {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}

/** Ctrl/Cmd+Z undoes; Ctrl/Cmd+Shift+Z and Ctrl/Cmd+Y redo. Anything else, Alt held among it, is not a history key. */
export function historyShortcut({ key, ctrlKey, metaKey, shiftKey, altKey }: ShortcutKeys): HistoryDirection | null {
  if (!(ctrlKey || metaKey) || altKey) return null;
  const letter = key.toLowerCase();
  if (letter === "z") return shiftKey ? "redo" : "undo";
  if (letter === "y" && !shiftKey) return "redo";
  return null;
}
