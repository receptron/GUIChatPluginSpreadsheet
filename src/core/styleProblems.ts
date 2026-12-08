// Cell styles a workbook gives that could not be read, for the reply to whoever wrote them. The card
// and the Excel download draw only the parts they read, so a misspelt colour is otherwise invisible.

import { indexToColumn } from "../engine/parser";
import { isRecord } from "../engine/guards";
import { ERROR_SAMPLES } from "./calculationErrors";
import { readCellStyle } from "./cellStyle";
import type { SpreadsheetSheet } from "./types";

export interface StyleProblems {
  count: number;
  /** `S!B2: color "teal" cannot be read` */
  samples: string[];
}

const problemsAt = (sheet: string, row: number, col: number, cell: unknown): string[] =>
  isRecord(cell) ? readCellStyle(cell["s"]).problems.map((problem) => `${sheet}!${indexToColumn(col)}${row + 1}: ${problem}`) : [];

/** Every unreadable part of a cell style in the workbook, sheet by sheet in reading order. */
export function styleProblems(sheets: SpreadsheetSheet[]): StyleProblems {
  const found = sheets.flatMap((sheet) =>
    Array.from(sheet.data, (row, rowIndex) =>
      Array.from(Array.isArray(row) ? row : [], (cell, colIndex) => problemsAt(sheet.name, rowIndex, colIndex, cell)).flat(),
    ).flat(),
  );
  return { count: found.length, samples: found.slice(0, ERROR_SAMPLES) };
}

/** The reply's sentence about them, or "" when there are none. */
export function styleProblemsNote({ count, samples }: StyleProblems): string {
  if (count === 0) return "";
  const more = count > samples.length ? `, and ${count - samples.length} more` : "";
  return ` ${count} cell style part(s) could not be read and are not drawn (a colour is #RRGGBB, #RGB or black, white, red, green, blue, yellow, cyan, magenta): ${samples.join("; ")}${more}.`;
}
