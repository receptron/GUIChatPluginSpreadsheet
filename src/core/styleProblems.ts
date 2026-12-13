// Cell styles a workbook gives that could not be read, for the reply to whoever wrote them. The card
// and the Excel download draw only the parts they read, so a misspelt colour is otherwise invisible.

import { indexToColumn } from "agentcalc/internal/parser";
import { isRecord } from "agentcalc/internal/guards";
import { ERROR_SAMPLES } from "./listedFew";
import { readCellStyle } from "./cellStyle";
import { readCellRuns } from "./cellRuns";
import { cutText } from "./cutText";
import type { SpreadsheetSheet } from "./types";

export interface StyleProblems {
  count: number;
  /** `S!B2: color "teal" cannot be read` */
  samples: string[];
}

const problemsAt = (sheet: string, row: number, col: number, cell: unknown): string[] =>
  isRecord(cell)
    ? [...readCellStyle(cell["s"]).problems, ...readCellRuns(cell).problems].map((problem) => `${cutText(sheet)}!${indexToColumn(col)}${row + 1}: ${problem}`)
    : [];

/** Every unreadable part of a cell style or its rich text in the workbook, sheet by sheet in reading order. */
export function styleProblems(sheets: SpreadsheetSheet[]): StyleProblems {
  const found = sheets.flatMap((sheet) =>
    Array.from(sheet.data, (row, rowIndex) =>
      Array.from(Array.isArray(row) ? row : [], (cell, colIndex) => problemsAt(sheet.name, rowIndex, colIndex, cell)).flat(),
    ).flat(),
  );
  return { count: found.length, samples: found.slice(0, ERROR_SAMPLES) };
}

/** The samples as a list, saying how many more there are. */
export function sampleList({ count, samples }: StyleProblems): string {
  const more = count > samples.length ? `, and ${count - samples.length} more` : "";
  return `${samples.join("; ")}${more}`;
}

/** The reply's sentence about them, or "" when there are none. */
export function styleProblemsNote(found: StyleProblems): string {
  if (found.count === 0) return "";
  return ` ${found.count} cell style or rich text part(s) could not be read and are not drawn (a colour is #RRGGBB, #RGB or black, white, red, green, blue, yellow, cyan, magenta): ${sampleList(found)}.`;
}
