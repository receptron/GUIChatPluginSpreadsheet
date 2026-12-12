// Layout entries a workbook gives that could not be read, for the reply to whoever wrote them: the card
// and the Excel download leave such an entry out, so a misspelt column is otherwise invisible.

import { ERROR_SAMPLES } from "./listedFew";
import { readSheetLayout } from "./sheetLayout";
import { readSheetVisibility } from "./sheetVisibility";
import { sampleList, type StyleProblems } from "./styleProblems";
import type { SpreadsheetSheet } from "./types";

/** Every layout entry or part left out, sheet by sheet: `S: columns entry 2: width -5 is not …`. */
export function sheetLayoutProblems(sheets: SpreadsheetSheet[]): StyleProblems {
  const found = sheets.flatMap((sheet) => {
    const visibility = readSheetVisibility(sheet.hidden).problem;
    return [...readSheetLayout(sheet).problems, ...(visibility === null ? [] : [visibility])].map((problem) => `${sheet.name}: ${problem}`);
  });
  return { count: found.length, samples: found.slice(0, ERROR_SAMPLES) };
}

/** The reply's sentence about them, or "" when there are none. */
export function sheetLayoutProblemsNote(found: StyleProblems): string {
  if (found.count === 0) return "";
  return ` ${found.count} layout part(s) (columns, rows, freeze, hidden) could not be read and are left out: ${sampleList(found)}.`;
}
