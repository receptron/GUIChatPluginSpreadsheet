// Small generated workbooks whose formulas read cells and ranges on two sheets, through a defined
// name too, for the checks that walk a workbook's formulas up or down. Rows and columns are 0-based.

import type { SpreadsheetSheet } from "../../src/core/types.js";
import { pick, type Random } from "../engine/seededRandom.js";
import type { Written } from "./writtenSheet.js";

const GRAPH_SHEETS = ["A", "B b"];
export const GRAPH_ROWS = 4;
export const GRAPH_COLS = 4;
const VALUE_SHARE = 0.4;
const BLANK_SHARE = 0.55;
const TERMS_MOST = 3;
const LARGEST_VALUE = 9;

const quoted = (sheet: string): string => (sheet === "A" ? "A" : `'${sheet}'`);
const column = (col: number): string => String.fromCharCode("A".charCodeAt(0) + col);
const at = (random: Random, size: number): number => Math.floor(random() * size);

/** One term of a formula: a cell, a cell on the other sheet, a small range, or the defined name. */
function term(random: Random): string {
  const [row, col] = [at(random, GRAPH_ROWS), at(random, GRAPH_COLS)];
  const kind = at(random, 4);
  if (kind === 0) return `${column(col)}${row + 1}`;
  if (kind === 1) return `${quoted(pick(random, GRAPH_SHEETS))}!${column(col)}${row + 1}`;
  if (kind === 2) return "Rate";
  const [bottom, right] = [row + at(random, GRAPH_ROWS - row), col + at(random, GRAPH_COLS - col)];
  return `SUM(${column(col)}${row + 1}:${column(right)}${bottom + 1})`;
}

function cell(random: Random): Written {
  const roll = random();
  if (roll < VALUE_SHARE) return 1 + at(random, LARGEST_VALUE);
  if (roll < BLANK_SHARE) return "";
  return `=${Array.from({ length: 1 + at(random, TERMS_MOST) }, () => term(random)).join("+")}`;
}

/** A workbook of GRAPH_SHEETS, each GRAPH_ROWS by GRAPH_COLS, with the workbook name Rate on A!A1. */
export function formulaGraph(random: Random): SpreadsheetSheet[] {
  const sheets: SpreadsheetSheet[] = GRAPH_SHEETS.map((name) => ({
    name,
    data: Array.from({ length: GRAPH_ROWS }, () => Array.from({ length: GRAPH_COLS }, () => ({ v: cell(random) }))),
  }));
  const [first] = sheets;
  if (first !== undefined) first.names = [{ name: "Rate", refersTo: "=A!$A$1" }];
  return sheets;
}
