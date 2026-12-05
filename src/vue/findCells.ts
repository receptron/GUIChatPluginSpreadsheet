// The cells of the shown sheet a find box matches: those whose text, as the card shows it, or whose
// formula holds the query, ignoring case. A formula is searched because it is not on the page, so the
// browser's own find cannot see it.

import { formulaIn } from "../core/workbookCells";
import type { CellCoord } from "./sheetHeadings";

const longest = (rows: readonly (readonly unknown[] | undefined)[]): number => rows.reduce((most, cells) => Math.max(most, cells?.length ?? 0), 0);

/** Every matching cell in reading order: by row, then by column. An empty query matches nothing. */
export function findMatches(texts: readonly (readonly string[])[], data: readonly (readonly unknown[])[], query: string): CellCoord[] {
  if (query === "") return [];
  const needle = query.toLowerCase();
  const holds = (text: string | null | undefined): boolean => text?.toLowerCase().includes(needle) ?? false;
  const rowCount = Math.max(texts.length, data.length);
  return Array.from({ length: rowCount }, (_, row) => row).flatMap((row) => {
    const columnCount = longest([texts[row], data[row]]);
    return Array.from({ length: columnCount }, (_, col) => ({ row, col })).filter(({ col }) => holds(texts[row]?.[col]) || holds(formulaIn(data[row]?.[col])));
  });
}

/** The match after (`step` 1) or before (`step` -1) `current`, wrapping around; 0 when there are none. */
export const stepMatch = (current: number, count: number, step: 1 | -1): number => (count === 0 ? 0 : (current + step + count) % count);
