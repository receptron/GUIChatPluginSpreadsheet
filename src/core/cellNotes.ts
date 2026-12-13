// A sheet's notes as written by a tool call, a saved file or a hand edit, read into the notes the card
// shows, the Excel download writes and the reply reads back. A note that cannot be read is left out and
// named; the others are kept, and the workbook is never refused over one. Pure.

import { isRecord } from "agentcalc/internal/guards";
import { isOnExcelGrid } from "agentcalc/internal/excelGrid";
import { columnToIndex, indexToColumn } from "agentcalc/internal/parser";
import { cutJson } from "./cutText";

export interface CellNote {
  row: number;
  col: number;
  text: string;
  author?: string;
}

export interface ReadNotes {
  notes: CellNote[];
  problems: string[];
}

const ONE_CELL = /^\s*\$?([A-Za-z]{1,3})\$?(\d+)\s*$/;

/** One A1 cell on Excel's grid (`B3`, `$B$3`) as 0-based row and column; null for anything else. */
export function readNoteCell(raw: unknown): { row: number; col: number } | null {
  if (typeof raw !== "string") return null;
  const [, letters = "", digits = ""] = ONE_CELL.exec(raw) ?? [];
  if (letters === "" || !isOnExcelGrid(`${letters}${digits}`)) return null;
  return { row: Number(digits) - 1, col: columnToIndex(letters.toUpperCase()) };
}

const noteAddress = ({ row, col }: { row: number; col: number }): string => `${indexToColumn(col)}${row + 1}`;

/** The note on the cell at `row`, `col`, if any. */
export const noteAt = (notes: readonly CellNote[], row: number, col: number): CellNote | undefined =>
  notes.find((note) => note.row === row && note.col === col);

type Read = { note: CellNote; problems: string[] } | { problem: string };

/** One entry as a note, or why it cannot be one. A blank author is none; one that is not text is dropped and named; the note stays. */
function readEntry(raw: unknown): Read {
  if (!isRecord(raw)) return { problem: "is not an object such as {cell, text}" };
  const place = readNoteCell(raw["cell"]);
  if (place === null) return { problem: `cell ${cutJson(raw["cell"])} is not one cell on this sheet such as B3` };
  const text = raw["text"];
  if (typeof text !== "string" || text.trim() === "") return { problem: `text ${cutJson(text)} is not text` };
  const author = raw["author"];
  if (author === undefined || (typeof author === "string" && author.trim() === "")) return { note: { ...place, text }, problems: [] };
  if (typeof author === "string") return { note: { ...place, text, author }, problems: [] };
  return { note: { ...place, text }, problems: [`author ${cutJson(author)} is not text and is left out`] };
}

interface Gathered {
  notes: CellNote[];
  problems: string[];
  /** The number of the note already on each cell, by address. */
  firstAt: Map<string, number>;
}

/** Entry `index` read into `gathered`, which it extends in place. */
function gather(gathered: Gathered, entry: unknown, index: number): Gathered {
  const label = `note ${index + 1}`;
  const read = readEntry(entry);
  if ("problem" in read) {
    gathered.problems.push(`${label}: ${read.problem}`);
    return gathered;
  }
  const address = noteAddress(read.note);
  const first = gathered.firstAt.get(address);
  if (first !== undefined) {
    gathered.problems.push(`${label}: ${address} already has note ${first}; this one is left out`);
    return gathered;
  }
  gathered.firstAt.set(address, index + 1);
  gathered.notes.push(read.note);
  gathered.problems.push(...read.problems.map((problem) => `${label}: ${problem}`));
  return gathered;
}

/** Each readable note in the order written, one per cell (the first written wins), and a line for each part left out. */
export function readCellNotes(raw: unknown): ReadNotes {
  if (raw === undefined) return { notes: [], problems: [] };
  if (!Array.isArray(raw)) return { notes: [], problems: [`notes must be a list, not ${cutJson(raw)}`] };
  const empty: Gathered = { notes: [], problems: [], firstAt: new Map() };
  const { notes, problems } = Array.from(raw, (entry: unknown) => entry).reduce(gather, empty);
  return { notes, problems };
}
