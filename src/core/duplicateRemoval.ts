// The rows Remove Duplicates keeps, as Google Sheets' DeleteDuplicatesRequest and pandas' drop_duplicates(subset,
// keep="first") keep them: the first row of each group holding the same values in the compared columns, in their
// order, values compared as DROPDUPLICATES compares them (case and type told apart, a blank read as empty text, so
// blank rows are duplicates of each other). Pure.

import { isRecord } from "agentcalc/internal/guards";
import { readNoteCell } from "./cellNotes";
import { rowIdentity } from "./duplicateRows";
import type { CellBlock } from "./cellBlocks";

/** The indices of the rows kept, each the first holding its values. */
export function firstOfEach(rows: readonly (readonly unknown[])[]): number[] {
  const seen = new Set<string>();
  return rows.flatMap((values, index) => {
    const identity = rowIdentity(values);
    if (seen.has(identity)) return [];
    seen.add(identity);
    return [index];
  });
}

/** The sheet rows from `top` in the order a removal lands them: the kept rows (offsets from `top`), then the removed
 *  ones, which end below the kept rows and are cleared. */
export function removalOrder(top: number, kept: readonly number[], count: number): number[] {
  const keptSet = new Set(kept);
  const removed = Array.from({ length: count }, (_, offset) => offset).filter((offset) => !keptSet.has(offset));
  return [...kept, ...removed].map((offset) => top + offset);
}

const inside = (area: CellBlock, { row, col }: { row: number; col: number }): boolean =>
  area.top <= row && row <= area.bottom && area.left <= col && col <= area.right;

/** A sheet's `notes` without those on cells of `area`, which a removal cleared; an entry that is no note is kept as written. */
export function notesOutside(raw: unknown, area: CellBlock): unknown {
  if (!Array.isArray(raw)) return raw;
  return raw.filter((note: unknown) => {
    const place = isRecord(note) ? readNoteCell(note["cell"]) : null;
    return place === null || !inside(area, place);
  });
}
