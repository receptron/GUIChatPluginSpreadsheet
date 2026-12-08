// Replace in what cells store: a constant's text or a formula, as Excel's Replace works on a cell's contents
// rather than on the value a formula shows. A formula a replace would leave unreadable is refused.

import type { SpreadsheetCellValue, SpreadsheetSheet, StorableCell } from "../core/types";
import { storedValue } from "../core/workbookCells";
import { parseNonStringInput } from "../engine";
import { isRecord } from "../engine/guards";
import { parseExcelFormula } from "./excelFormulaParser";
import { textHolds, type MatchOptions } from "./findCells";
import type { CellCoord } from "./sheetHeadings";

/** A cell's replace: the cell it becomes; no match in what it stores; a match whose replace changes nothing
 *  (`t` by `T` in `T`, ignoring case); or refused because its formula would not read. */
export type CellReplace = { kind: "replaced"; cell: StorableCell } | { kind: "unmatched" } | { kind: "unchanged" } | { kind: "refused" };

// Each character lowered on its own, kept when lowering would change its length, so a position in the
// lowered text is the same position in the text.
const lowered = (text: string): string =>
  Array.from(text, (character) => {
    const lower = character.toLowerCase();
    return lower.length === character.length ? lower : character;
  }).join("");

/** `text` with each occurrence of `query` replaced, left to right; null when it holds none. An empty query holds none. */
export function replacedText(text: string, query: string, replacement: string, options: MatchOptions): string | null {
  if (query === "") return null;
  if (options.wholeCell) return textHolds(text, query, options) ? replacement : null;
  const pieces = (options.matchCase ? text : lowered(text)).split(options.matchCase ? query : lowered(query));
  if (pieces.length === 1) return null;
  const kept: string[] = [];
  pieces.reduce((at, piece) => {
    kept.push(text.slice(at, at + piece.length));
    return at + piece.length + query.length;
  }, 0);
  return kept.join(replacement);
}

const BOOLEAN_TEXTS: Readonly<Record<string, boolean>> = { TRUE: true, FALSE: false };

const storedText = (value: SpreadsheetCellValue): string => (typeof value === "boolean" ? (value ? "TRUE" : "FALSE") : String(value));

/** The replaced text stored as the kind of value it was: a number stays a number while it reads as one, a logical while it is TRUE or FALSE. */
function retyped(text: string, was: SpreadsheetCellValue): SpreadsheetCellValue {
  if (typeof was === "number") {
    const read = parseNonStringInput(text);
    return typeof read === "number" ? read : text;
  }
  if (typeof was === "boolean") return BOOLEAN_TEXTS[text.toUpperCase()] ?? text;
  return text;
}

const formulaBody = (value: SpreadsheetCellValue): string | null => (typeof value === "string" && value.startsWith("=") ? value.slice(1) : null);

const reads = (body: string): boolean => parseExcelFormula(body) !== null;

/** A formula the replace leaves unreadable is refused, unless it was a formula that could not be read before either. */
function breaksFormula(was: SpreadsheetCellValue, now: SpreadsheetCellValue): boolean {
  const body = formulaBody(now);
  if (body === null || reads(body)) return false;
  const before = formulaBody(was);
  return before === null || reads(before);
}

const isCellValue = (value: unknown): value is SpreadsheetCellValue => typeof value === "string" || typeof value === "number" || typeof value === "boolean";

/** `cell` with `query` replaced in what it stores, its format and style kept. */
export function replacedCell(cell: StorableCell | undefined, query: string, replacement: string, options: MatchOptions): CellReplace {
  const was = storedValue(cell);
  if (!isCellValue(was)) return { kind: "unmatched" };
  const text = replacedText(storedText(was), query, replacement, options);
  if (text === null) return { kind: "unmatched" };
  const now = retyped(text, was);
  if (now === was) return { kind: "unchanged" };
  if (breaksFormula(was, now)) return { kind: "refused" };
  return { kind: "replaced", cell: isRecord(cell) ? { ...cell, v: now } : now };
}

/** A replace over some cells of a sheet: the sheets after it, and how many cells were replaced or refused. */
export interface SheetReplace {
  sheets: SpreadsheetSheet[];
  replaced: number;
  refused: number;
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
  if (!sheet) return { sheets: [...sheets], replaced: 0, refused: 0 };
  const outcomes = cells.map((at) => ({ at, outcome: replacedCell(sheet.data[at.row]?.[at.col], query, replacement, options) }));
  // Rows are copied as they are written, so the sheets given stay as they were.
  const data = [...sheet.data];
  outcomes.forEach(({ at, outcome }) => {
    const row = data[at.row];
    if (outcome.kind === "replaced" && row) data[at.row] = withCellAt(row, at.col, outcome.cell);
  });
  const count = (kind: CellReplace["kind"]): number => outcomes.filter(({ outcome }) => outcome.kind === kind).length;
  return { sheets: sheets.map((each, index) => (index === sheetIndex ? { ...sheet, data } : each)), replaced: count("replaced"), refused: count("refused") };
}
