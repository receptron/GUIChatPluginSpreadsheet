// The cells of the shown sheet a find box matches: those whose text, as the card shows it, or whose
// formula holds the query, ignoring case unless asked to match it. A formula is searched because it is
// not on the page, so the browser's own find cannot see it.

import { formulaIn } from "../core/workbookCells";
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

/** Every matching cell in reading order: by row, then by column. An empty query matches nothing. */
export function findMatches(
  texts: readonly (readonly string[])[],
  data: readonly (readonly unknown[])[],
  query: string,
  options: MatchOptions = ANY_CASE_ANYWHERE,
): CellCoord[] {
  if (query === "") return [];
  const holds = (text: string | null | undefined): boolean => (text === null || text === undefined ? false : textHolds(text, query, options));
  const rowCount = Math.max(texts.length, data.length);
  return Array.from({ length: rowCount }, (_, row) => row).flatMap((row) => {
    const columnCount = longest([texts[row], data[row]]);
    return Array.from({ length: columnCount }, (_, col) => ({ row, col })).filter(({ col }) => holds(texts[row]?.[col]) || holds(formulaIn(data[row]?.[col])));
  });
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
