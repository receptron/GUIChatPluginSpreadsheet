// What a workbook's sheet protection says to whoever wrote it: the parts that could not be read, and
// unlocked ranges too large for the Excel download to unlock every cell of. Neither is visible otherwise.

import { ERROR_SAMPLES } from "./calculationErrors";
import { readProtectionOf } from "./sheetProtection";
import { MAX_UNLOCKED_CELLS, unlockedCells } from "./unlockedCells";
import { sampleList, type StyleProblems } from "./styleProblems";
import type { SpreadsheetSheet } from "./types";

function problemsOf(sheet: SpreadsheetSheet): string[] {
  const { protection, problems } = readProtectionOf(sheet);
  const cut = protection !== null && unlockedCells(protection).cut;
  const tooLarge = cut
    ? [
        `the unlocked ranges are too large for the Excel download, which unlocks at most ${MAX_UNLOCKED_CELLS.toLocaleString("en-US")} cells and only the first ones`,
      ]
    : [];
  return [...problems, ...tooLarge].map((problem) => `${sheet.name}: ${problem}`);
}

/** Every such part, sheet by sheet: `S: unlocked range "B" is no A1 range on this sheet, …`. */
export function protectionProblems(sheets: SpreadsheetSheet[]): StyleProblems {
  const found = sheets.flatMap(problemsOf);
  return { count: found.length, samples: found.slice(0, ERROR_SAMPLES) };
}

/** The reply's sentence about them, or "" when there are none. */
export function protectionProblemsNote(found: StyleProblems): string {
  if (found.count === 0) return "";
  return ` ${found.count} sheet protection part(s) need attention: ${sampleList(found)}.`;
}
