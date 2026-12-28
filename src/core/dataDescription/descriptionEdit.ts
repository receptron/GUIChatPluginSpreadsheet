// What `updateDescription` may change (Revision 25, §5): fields that do not change how values are read. Pure.

import { descriptionProblem, isDataDescription } from "./guards.js";
import type { Access, DataDescription, Note } from "./types.js";

/** A value replaces the field, `null` removes it, a field left out is unchanged. */
export interface DescriptionEdit {
  title?: string | null;
  summary?: string | null;
  notes?: Note[] | null;
  access?: Access | null;
  annotations?: Record<string, unknown> | null;
}

const EDITABLE: readonly (keyof DescriptionEdit)[] = ["title", "summary", "notes", "access", "annotations"];

/** The edited description, or why the edit would leave it invalid. Unknown properties are copied as they are. */
export function applyEdit(description: DataDescription, edit: DescriptionEdit): { edited: DataDescription } | { problem: string } {
  const touched = new Set<string>(EDITABLE.filter((key) => edit[key] !== undefined));
  const kept = Object.entries(description).filter(([key]) => !touched.has(key));
  const set = EDITABLE.flatMap((key): [string, unknown][] => (touched.has(key) && edit[key] !== null ? [[key, edit[key]]] : []));
  const next: Record<string, unknown> = Object.fromEntries([...kept, ...set]);
  return isDataDescription(next) ? { edited: next } : { problem: descriptionProblem(next) ?? "not a description" };
}
