// The calculated values of the ranges an agent asked for in `values`: what a summary, a spill or a
// dashboard shows. The saved file holds formulas, not results, so the reply is where they are read.

import { NO_CUSTOM_FUNCTIONS, type CustomFunctionSet } from "agentcalc/internal/customFunctions";
import { calculatedRange, parseRange } from "./rangeValues";
import { rangeValuesLine } from "./rangeValuesText";
import { listedFewShown } from "./listedFew";
import type { SpreadsheetSheet } from "./types";

/** How many ranges one reply reads; the rest are counted. */
export const VALUES_RANGES = 5;

const prefixOf = (range: string): string => range.slice(0, range.lastIndexOf("!") + 1);

/** One range's line, or why it could not be read. */
function rangeLine(sheets: SpreadsheetSheet[], written: string, functions: CustomFunctionSet): string {
  try {
    const rows = calculatedRange(sheets, written, functions);
    const range = written.trim();
    const bounds = parseRange(range);
    return rangeValuesLine(range, { prefix: prefixOf(range), top: bounds?.startRow ?? 0, left: bounds?.startCol ?? 0 }, rows);
  } catch (error) {
    return `${error instanceof Error ? error.message : String(error)}.`;
  }
}

/** The text a reply carries about the ranges asked for, or "" when none were. */
export function rangeValuesNote(sheets: SpreadsheetSheet[], ranges: string[], functions: CustomFunctionSet = NO_CUSTOM_FUNCTIONS): string {
  if (ranges.length === 0) return "";
  const lines = listedFewShown(
    ranges,
    (range) => `- ${rangeLine(sheets, range, functions)}`,
    "\n",
    VALUES_RANGES,
    (more) => `\n- ${more} more range(s) not read: at most ${VALUES_RANGES} a reply.`,
  );
  return `\nThe calculated values asked for, as rows (trailing blank rows and columns left out; null is a blank cell):\n${lines}`;
}
