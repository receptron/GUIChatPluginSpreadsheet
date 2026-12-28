// What `updateDescription` may change (Revision 25, §5): fields that do not change how values are read. Pure.
// Kept objects keep what this edit does not name, so another plugin's data or a newer property is never dropped.

import { descriptionProblem, isDataDescription } from "./guards.js";
import type { Access, DataDescription, Note } from "./types.js";

export interface DescriptionEdit {
  /** A value replaces it, `null` removes it. */
  title?: string | null;
  summary?: string | null;
  /** Merged into the stored access: the properties named change, the others stay. */
  access?: Access;
  /** Per extension id: a value replaces that id's annotation, `null` removes it, other ids stay. */
  annotations?: Record<string, unknown>;
  /** Appended to the stored notes. */
  addNotes?: Note[];
}

type Entry = [string, unknown];

const textEntry = (key: "title" | "summary", stored: unknown, edit: DescriptionEdit): Entry[] => {
  const value = edit[key] === undefined ? stored : edit[key];
  return value === null || value === undefined ? [] : [[key, value]];
};

function annotationsEntry(stored: Record<string, unknown> | undefined, edit: Record<string, unknown> | undefined): Entry[] {
  if (edit === undefined) return stored === undefined ? [] : [["annotations", stored]];
  const removed = new Set(Object.keys(edit).filter((id) => edit[id] === null));
  const merged = Object.entries({ ...stored, ...edit }).filter(([id]) => !removed.has(id));
  return merged.length === 0 ? [] : [["annotations", Object.fromEntries(merged)]];
}

const accessEntry = (stored: Access | undefined, edit: Access | undefined): Entry[] =>
  stored === undefined && edit === undefined ? [] : [["access", { ...stored, ...edit }]];

const notesEntry = (stored: Note[] | undefined, added: Note[] | undefined): Entry[] =>
  stored === undefined && added === undefined ? [] : [["notes", [...(stored ?? []), ...(added ?? [])]]];

const EDITED_KEYS = new Set(["title", "summary", "access", "annotations", "notes"]);

/** The edited description, or why the edit would leave it invalid. Everything not edited is copied as it is. */
export function applyEdit(description: DataDescription, edit: DescriptionEdit): { edited: DataDescription } | { problem: string } {
  const kept = Object.entries(description).filter(([key]) => !EDITED_KEYS.has(key));
  const next: Record<string, unknown> = Object.fromEntries([
    ...kept,
    ...textEntry("title", description.title, edit),
    ...textEntry("summary", description.summary, edit),
    ...accessEntry(description.access, edit.access),
    ...annotationsEntry(description.annotations, edit.annotations),
    ...notesEntry(description.notes, edit.addNotes),
  ]);
  return isDataDescription(next) ? { edited: next } : { problem: descriptionProblem(next) ?? "not a description" };
}
