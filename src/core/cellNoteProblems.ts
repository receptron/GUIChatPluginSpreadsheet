// Notes a workbook gives that could not be read, for the reply to whoever wrote them: the card and the
// Excel download leave such a note out, so a misspelt cell is otherwise invisible.

import { ERROR_SAMPLES } from "./calculationErrors";
import { readCellNotes } from "./cellNotes";
import { sampleList, type StyleProblems } from "./styleProblems";
import type { SpreadsheetSheet } from "./types";
import { cutText } from "./cutText";

/** Every note or part of one left out, sheet by sheet: `S: note 2: cell "B3:C4" is not one cell …`. */
export function cellNoteProblems(sheets: SpreadsheetSheet[]): StyleProblems {
  const found = sheets.flatMap((sheet) => readCellNotes(sheet.notes).problems.map((problem) => `${cutText(sheet.name)}: ${problem}`));
  return { count: found.length, samples: found.slice(0, ERROR_SAMPLES) };
}

/** The reply's sentence about them, or "" when there are none. */
export function cellNoteProblemsNote(found: StyleProblems): string {
  if (found.count === 0) return "";
  return ` ${found.count} note part(s) could not be read; a note that cannot be read is not shown: ${sampleList(found)}.`;
}
