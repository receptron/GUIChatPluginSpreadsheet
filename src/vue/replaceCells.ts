// Replace in what cells store: a constant's text or a formula, as Excel's Replace works on a cell's contents
// rather than on the value a formula shows. A formula a replace would leave unreadable is refused.

import type { SpreadsheetCellValue, SpreadsheetSheet, StorableCell } from "../core/types";
import { storedValue } from "../core/workbookCells";
import { parseNonStringInput } from "agentcalc/internal/index";
import { isRecord } from "agentcalc/internal/guards";
import { parseExcelFormula } from "./excelFormulaParser";
import { excelStoredFormula } from "./xlsxFormula";
import { storedTextOf, textHolds, type MatchOptions } from "./findCells";
import { occurrences } from "./textOccurrences";
import type { CellCoord } from "./sheetHeadings";
import { mayEditCell } from "../core/editableCell";
import { protectionOf } from "../core/sheetProtection";
import { writtenCell } from "../core/workbookEditState";

/** A cell's replace: the cell it becomes; no match in what it stores; a match whose replace changes nothing
 *  (`t` by `T` in `T`, ignoring case); or refused because its formula would not read. */
export type CellReplace = { kind: "replaced"; cell: StorableCell } | { kind: "unmatched" } | { kind: "unchanged" } | { kind: "refused" };

/** `text` with each occurrence of `query` replaced, left to right; null when it holds none. An empty query holds none. */
export function replacedText(text: string, query: string, replacement: string, options: MatchOptions): string | null {
  if (query === "") return null;
  if (options.wholeCell) return textHolds(text, query, options) ? replacement : null;
  const found = occurrences(text, query, options.matchCase);
  if (found.length === 0) return null;
  const kept: string[] = [];
  const end = found.reduce((at, { start, end: after }) => {
    kept.push(text.slice(at, start));
    return after;
  }, 0);
  kept.push(text.slice(end));
  return kept.join(replacement);
}

const BOOLEAN_TEXTS: Readonly<Record<string, boolean>> = { TRUE: true, FALSE: false };

/** The replaced text stored as the kind of value it was: a number stays a number while it reads as one, a logical while it is TRUE or FALSE. */
function retyped(text: string, was: SpreadsheetCellValue): SpreadsheetCellValue {
  if (typeof was === "number") {
    const read = parseNonStringInput(text);
    // A number past the largest one (`1e309`) would be saved as null, so it stays text.
    return typeof read === "number" && Number.isFinite(read) ? read : text;
  }
  if (typeof was === "boolean") return BOOLEAN_TEXTS[text.toUpperCase()] ?? text;
  return text;
}

const formulaBody = (value: SpreadsheetCellValue): string | null => (typeof value === "string" && value.startsWith("=") ? value.slice(1) : null);

const reads = (body: string): boolean => parseExcelFormula(body) !== null;

// What Excel itself would take: its grammar, its functions, and references where it needs them (`A1 1` is not).
const readsInExcel = (body: string): boolean => excelStoredFormula(body) !== null;

/** A formula the replace leaves unreadable is refused, and so is one it takes out of Excel's reach; a formula
 *  that was already out of reach is held only to the grammar. Text that becomes a formula must read. */
function breaksFormula(was: SpreadsheetCellValue, now: SpreadsheetCellValue): boolean {
  const body = formulaBody(now);
  if (body === null) return false;
  const before = formulaBody(was);
  if (before === null) return !reads(body);
  return (reads(before) && !reads(body)) || (readsInExcel(before) && !readsInExcel(body));
}

const isCellValue = (value: unknown): value is SpreadsheetCellValue => typeof value === "string" || typeof value === "number" || typeof value === "boolean";

/** `cell` with `query` replaced in what it stores, its format and style kept; its rich text goes with the old text, as any value write's does (writtenCell). */
export function replacedCell(cell: StorableCell | undefined, query: string, replacement: string, options: MatchOptions): CellReplace {
  const was = storedValue(cell);
  const stored = storedTextOf(cell);
  if (!isCellValue(was) || stored === null) return { kind: "unmatched" };
  const text = replacedText(stored, query, replacement, options);
  if (text === null) return { kind: "unmatched" };
  const now = retyped(text, was);
  if (now === was) return { kind: "unchanged" };
  if (breaksFormula(was, now)) return { kind: "refused" };
  return { kind: "replaced", cell: isRecord(cell) ? writtenCell(cell, { v: now }) : now };
}

/** A replace over some cells of a sheet: the sheets after it, and how many cells were replaced, refused, or left as locked. */
export interface SheetReplace {
  sheets: SpreadsheetSheet[];
  replaced: number;
  refused: number;
  locked: number;
}

/** A cell's replace on `sheet`: a cell its protection locks is left as it is wherever the replace would change it, as in Excel. */
type SheetCellReplace = CellReplace | { kind: "locked" };

function replacedOnSheet(sheet: SpreadsheetSheet, at: CellCoord, query: string, replacement: string, options: MatchOptions): SheetCellReplace {
  const outcome = replacedCell(sheet.data[at.row]?.[at.col], query, replacement, options);
  const changes = outcome.kind === "replaced" || outcome.kind === "refused";
  return changes && !mayEditCell(protectionOf(sheet), at.row, at.col) ? { kind: "locked" } : outcome;
}

// Built by index, as `map` would skip a hole in the row and leave the cell unwritten.
const withCellAt = (cells: readonly StorableCell[], col: number, cell: StorableCell): StorableCell[] =>
  Array.from({ length: Math.max(cells.length, col + 1) }, (_, index) => (index === col ? cell : (cells[index] ?? null)));

/** `sheets` with `query` replaced in each of `cells` on the sheet at `sheetIndex`; `sheets` itself is left as it was. */
export function replacedInSheet(
  sheets: readonly SpreadsheetSheet[],
  sheetIndex: number,
  cells: readonly CellCoord[],
  query: string,
  replacement: string,
  options: MatchOptions,
): SheetReplace {
  const sheet = sheets[sheetIndex];
  if (!sheet) return { sheets: [...sheets], replaced: 0, refused: 0, locked: 0 };
  const outcomes = cells.map((at) => ({ at, outcome: replacedOnSheet(sheet, at, query, replacement, options) }));
  // Rows are copied as they are written, so the sheets given stay as they were.
  const data = [...sheet.data];
  outcomes.forEach(({ at, outcome }) => {
    const row = data[at.row];
    if (outcome.kind === "replaced" && row) data[at.row] = withCellAt(row, at.col, outcome.cell);
  });
  const count = (kind: SheetCellReplace["kind"]): number => outcomes.filter(({ outcome }) => outcome.kind === kind).length;
  const written = sheets.map((each, index) => (index === sheetIndex ? { ...sheet, data } : each));
  return { sheets: written, replaced: count("replaced"), refused: count("refused"), locked: count("locked") };
}
