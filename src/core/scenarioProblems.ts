// Scenarios a workbook gives that cannot be read, for the reply to whoever wrote them: the rest are kept.

import { ERROR_SAMPLES } from "./calculationErrors";
import { readScenarios } from "./scenarios";
import { sampleList, type StyleProblems } from "./styleProblems";
import type { SpreadsheetSheet } from "./types";

/** Every scenario not read: `S: scenario 2: …`. */
export function scenarioProblems(sheets: readonly SpreadsheetSheet[]): StyleProblems {
  const found = sheets.flatMap((sheet) => readScenarios(sheet.scenarios).problems.map((problem) => `${sheet.name}: ${problem}`));
  return { count: found.length, samples: found.slice(0, ERROR_SAMPLES) };
}

/** The reply's sentence about them, or "" when there are none. */
export const scenarioProblemsNote = (found: StyleProblems): string => (found.count === 0 ? "" : ` ${found.count} scenario problem(s): ${sampleList(found)}.`);
