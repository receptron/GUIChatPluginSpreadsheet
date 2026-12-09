// The cells of the shown sheet a find box matches: those whose text, as the card shows it, or whose
// formula holds the query, ignoring case unless asked to match it. A formula is searched because it is
// not on the page, so the browser's own find cannot see it.

import { formulaIn, storedValue } from "../core/workbookCells";
import type { CellCoord } from "./sheetHeadings";

const longest = (rows: readonly (readonly unknown[] | undefined)[]): number => rows.reduce((most, cells) => Math.max(most, cells?.length ?? 0), 0);

/** How a text is matched: `matchCase` tells capitals apart, `wholeCell` asks for the whole text to be the query. */
export interface MatchOptions {
  matchCase: boolean;
  wholeCell: boolean;
}

export const ANY_CASE_ANYWHERE: MatchOptions = { matchCase: false, wholeCell: false };

/** Whether `text` holds `query` as `options` say. */
export function textHolds(text: string, query: string, { matchCase, wholeCell }: MatchOptions): boolean {
  const [haystack, needle] = matchCase ? [text, query] : [text.toLowerCase(), query.toLowerCase()];
  return wholeCell ? haystack === needle : haystack.includes(needle);
}

/** What a cell stores, as text: a constant as written (a logical as TRUE or FALSE), or its formula; null when it stores none. */
export function storedTextOf(cell: unknown): string | null {
  const value = storedValue(cell);
  if (typeof value === "boolean") return value ? "TRUE" : "FALSE";
  return typeof value === "string" || typeof value === "number" ? String(value) : null;
}

/** Every matching cell in reading order: by row, then by column. An empty query matches nothing. With
 *  `inContents`, a cell matches by what it stores alone, as Excel's Replace looks, not by the text it shows. */
export function findMatches(
  texts: readonly (readonly string[])[],
  data: readonly (readonly unknown[])[],
  query: string,
  options: MatchOptions = ANY_CASE_ANYWHERE,
  inContents = false,
): CellCoord[] {
  if (query === "") return [];
  const holds = (text: string | null | undefined): boolean => (text === null || text === undefined ? false : textHolds(text, query, options));
  const matches = ({ row, col }: CellCoord): boolean => {
    const stored = data[row]?.[col];
    return inContents ? holds(storedTextOf(stored)) : holds(texts[row]?.[col]) || holds(formulaIn(stored));
  };
  const rowCount = Math.max(texts.length, data.length);
  return Array.from({ length: rowCount }, (_, row) => row).flatMap((row) =>
    Array.from({ length: longest([texts[row], data[row]]) }, (_, col) => ({ row, col })).filter(matches),
  );
}

/** The match after (`step` 1) or before (`step` -1) `current`, wrapping around; 0 when there are none. */
export const stepMatch = (current: number, count: number, step: 1 | -1): number => (count === 0 ? 0 : (current + step + count) % count);

const isAfter = (match: CellCoord, cell: CellCoord): boolean => match.row > cell.row || (match.row === cell.row && match.col > cell.col);

/** The index of the first match after `cell` in reading order, wrapping to the first: where a find goes on from after a replace. */
export const indexAfter = (matches: readonly CellCoord[], cell: CellCoord): number =>
  Math.max(
    0,
    matches.findIndex((match) => isAfter(match, cell)),
  );

/** The index of the first match at or after `cell` in reading order, wrapping to the first: where a find stays after its cells moved. */
export const indexFrom = (matches: readonly CellCoord[], cell: CellCoord): number =>
  Math.max(
    0,
    matches.findIndex((match) => !isAfter(cell, match)),
  );
