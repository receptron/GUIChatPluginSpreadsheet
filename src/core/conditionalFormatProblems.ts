// Conditional formats a workbook gives that could not be read, for the reply to whoever wrote them: the
// card and the Excel download leave such a rule out, so a misspelt type is otherwise invisible.

import { ERROR_SAMPLES } from "./calculationErrors";
import { readConditionalFormats } from "./conditionalFormat";
import { sampleList, type StyleProblems } from "./styleProblems";
import { cutText } from "./cutText";
import type { SpreadsheetSheet } from "./types";

/** Every rule or part of one left out, sheet by sheet: `S: rule 2: type "heat" is no rule type`. */
export function conditionalFormatProblems(sheets: SpreadsheetSheet[]): StyleProblems {
  const found = sheets.flatMap((sheet) =>
    readConditionalFormats(sheet.conditionalFormats, Array.isArray(sheet.data) ? sheet.data.length : 0).problems.map(
      (problem) => `${cutText(sheet.name)}: ${problem}`,
    ),
  );
  return { count: found.length, samples: found.slice(0, ERROR_SAMPLES) };
}

/** The reply's sentence about them, or "" when there are none. */
export function conditionalFormatProblemsNote(found: StyleProblems): string {
  if (found.count === 0) return "";
  return ` ${found.count} conditional format part(s) could not be read; a rule that cannot be read is not drawn: ${sampleList(found)}.`;
}
