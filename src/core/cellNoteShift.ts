// A sheet's notes after rows or columns of one sheet are inserted or deleted: a note moves with its cell,
// as Excel moves a note, and goes with it when its row or column is deleted. Pure.

import { isRecord } from "agentcalc/internal/guards";
import { withReferencesShifted, type FormulaHome, type SheetAxisChange } from "agentcalc/internal/referenceShift";
import { readCellNotes, readNoteCell } from "./cellNotes";

const DELETED = "#REF!";
/** A row written with leading zeros (`A01`): the reader takes it, but a formula reference would not move. */
const ROW_ZEROS = /^(\s*\$?[A-Za-z]+\$?)0+(?=\d)/;

/** One note after the change, in a list; an empty list when its cell is deleted. An entry it cannot read is kept as written. */
function shiftedNote(note: unknown, home: FormulaHome, change: SheetAxisChange): unknown[] {
  if (!isRecord(note) || typeof note["cell"] !== "string" || readNoteCell(note["cell"]) === null) return [note];
  const cell = note["cell"].replace(ROW_ZEROS, "$1");
  const shifted = withReferencesShifted(`=${cell}`, home, change).slice(1);
  if (shifted === cell) return [note];
  return shifted.trim().endsWith(DELETED) ? [] : [{ ...note, cell: shifted }];
}

/** `raw` (a sheet's `notes`, standing on `home.sheet`) after `change`; anything not a list kept as it is. */
export function shiftedNotes(raw: unknown, home: FormulaHome, change: SheetAxisChange): unknown {
  return Array.isArray(raw) ? raw.flatMap((note) => shiftedNote(note, home, change)) : raw;
}

/** The 1-based row or column of a sheet's farthest readable note; 0 when it has none. */
export const lastNoted = (raw: unknown, axis: SheetAxisChange["axis"]): number =>
  readCellNotes(raw).notes.reduce((last, note) => Math.max(last, (axis === "row" ? note.row : note.col) + 1), 0);
