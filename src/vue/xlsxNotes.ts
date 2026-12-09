// A sheet's notes put on its SheetJS cells as comments, which SheetJS writes as Excel notes: hidden
// until the cell is pointed at, as Excel shows a note. A noted blank gets a stub cell to carry it. Pure.

import * as XLSX from "xlsx";
import type { CellNote } from "../core/cellNotes";

/** The comment SheetJS writes for `note`. */
function commentOf(note: CellNote): XLSX.Comments {
  const comments: XLSX.Comments = [{ a: note.author ?? "", t: note.text }];
  comments.hidden = true;
  return comments;
}

/** `worksheet` with each note on its cell, and its range grown to hold them. */
export function withNotes(worksheet: XLSX.WorkSheet, notes: readonly CellNote[]): XLSX.WorkSheet {
  if (notes.length === 0) return worksheet;
  const range = XLSX.utils.decode_range(worksheet["!ref"] ?? "A1");
  const noted = notes.map((note) => {
    const ref = XLSX.utils.encode_cell({ r: note.row, c: note.col });
    range.e = { r: Math.max(range.e.r, note.row), c: Math.max(range.e.c, note.col) };
    const cell: XLSX.CellObject = worksheet[ref] ?? { t: "z" };
    return [ref, { ...cell, c: commentOf(note) }] as const;
  });
  return { ...worksheet, ...Object.fromEntries(noted), "!ref": XLSX.utils.encode_range(range) };
}
