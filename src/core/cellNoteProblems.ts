// Notes a workbook gives that could not be read, for the reply to whoever wrote them: the card and the
// Excel download leave such a note out, so a misspelt cell is otherwise invisible.

import { ERROR_SAMPLES } from "./calculationErrors";
import { readCellNotes } from "./cellNotes";
import { type StyleProblems } from "./styleProblems";
import type { SpreadsheetSheet } from "./types";

/** Every note or part of one left out, sheet by sheet: `S: note 2: cell "B3:C4" is not one cell …`. */
export function cellNoteProblems(sheets: SpreadsheetSheet[]): StyleProblems {
  const found = sheets.flatMap((sheet) => readCellNotes(sheet.notes).problems.map((problem) => `${sheet.name}: ${problem}`));
  return { count: found.length, samples: found.slice(0, ERROR_SAMPLES) };
}

/** The reply's sentence about them, or "" when there are none. */
export function cellNoteProblemsNote({ count, samples }: StyleProblems): string {
  if (count === 0) return "";
  const more = count > samples.length ? `, and ${count - samples.length} more` : "";
  return ` ${count} note part(s) could not be read; a note that cannot be read is not shown: ${samples.join("; ")}${more}.`;
}
