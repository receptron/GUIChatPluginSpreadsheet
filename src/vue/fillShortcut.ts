// The keys that fill a selection, as Excel and Sheets take them: Ctrl+D fills down and Ctrl+R fills
// right, Cmd on a Mac. Pure.

import type { FillDirection } from "./cellFill";

/** The parts of a key event the shortcut reads. */
export interface FillKeys {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}

const DIRECTION_BY_LETTER: Readonly<Record<string, FillDirection>> = { d: "down", r: "right" };

/** The fill a key asks for, or null; Shift or Alt held makes it another shortcut. */
export function fillShortcut({ key, ctrlKey, metaKey, shiftKey, altKey }: FillKeys): FillDirection | null {
  if (!(ctrlKey || metaKey) || shiftKey || altKey) return null;
  return DIRECTION_BY_LETTER[key.toLowerCase()] ?? null;
}
