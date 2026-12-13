// An opened worksheet's notes: the comments SheetJS reads onto its cells (`c`), Excel's notes and threaded
// comments alike, as the sheet's `notes` (cellNotes.ts reads them). Pure: SheetJS's worksheet in.

import { isRecord } from "agentcalc/internal/guards";
import { readNoteCell } from "./cellNotes";

/** The most notes a sheet takes from a file; the rest are counted in the reply. */
const MAX_XLSX_NOTES = 5_000;

/** A note as a sheet's `notes` holds it. */
export interface NoteSpec {
  cell: string;
  text: string;
  author?: string;
}

export interface SheetNotes {
  notes: NoteSpec[];
  /** Notes past the limit, left out. */
  cut: number;
}

interface Entry {
  author: string;
  text: string;
}

// The author SheetJS writes for a note that has none, read back as none.
const SHEETJS_NO_AUTHOR = "sheetjsghost";

const authorOf = (raw: unknown): string => (typeof raw === "string" && raw !== SHEETJS_NO_AUTHOR && raw.trim() !== "" ? raw : "");

const entryOf = (raw: unknown): Entry | null => (isRecord(raw) && typeof raw["t"] === "string" ? { author: authorOf(raw["a"]), text: raw["t"] } : null);

/** `text` without the "Author:" line Excel writes first in a note, when it names `author`. */
function withoutAuthorLine(text: string, author: string): string {
  const line = `${author}:`;
  return author !== "" && text.startsWith(line) && /^\r?\n/.test(text.slice(line.length)) ? text.slice(line.length).replace(/^\r?\n/, "") : text;
}

/** One cell's comment entries as a note: one entry as it is, a thread's replies joined after each one's author. */
function noteOf(cell: string, entries: readonly Entry[]): NoteSpec | null {
  const [first] = entries;
  if (first === undefined) return null;
  const text =
    entries.length === 1
      ? withoutAuthorLine(first.text, first.author)
      : entries.map(({ author, text: said }) => (author === "" ? said : `${author}: ${said}`)).join("\n");
  if (text.trim() === "") return null;
  return first.author === "" ? { cell, text } : { cell, text, author: first.author };
}

/** The note a worksheet key holds, if the key is a cell on Excel's grid with a comment that reads. */
function noteAt(key: string, value: unknown): NoteSpec | null {
  if (key.startsWith("!") || !isRecord(value) || !Array.isArray(value["c"]) || readNoteCell(key) === null) return null;
  const entries = Array.from(value["c"], (raw: unknown) => entryOf(raw)).filter((entry) => entry !== null);
  return noteOf(key, entries);
}

/** The notes on `worksheet`'s cells, at most `limit` of them, and how many past it were left out. */
export function worksheetNotes(worksheet: Record<string, unknown>, limit: number = MAX_XLSX_NOTES): SheetNotes {
  const notes = Object.entries(worksheet).flatMap(([key, value]) => noteAt(key, value) ?? []);
  return { notes: notes.slice(0, limit), cut: Math.max(0, notes.length - limit) };
}
