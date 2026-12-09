// The replace half of the find bar: what to put in place of the query, and replacing in the current match
// or in every match. A replace is saved as an edit, so it can be undone.

import { ref, watch, type ComputedRef, type Ref } from "vue";
import type { SpreadsheetSheet } from "../core/types";
import type { MatchOptions } from "./findCells";
import { replacedInSheet } from "./replaceCells";
import type { CellCoord } from "./sheetHeadings";
import { heldSheets } from "./useEditHistory";

export interface ReplaceSources {
  editableData: Ref<string>;
  activeSheetIndex: Ref<number>;
  query: Ref<string>;
  options: ComputedRef<MatchOptions>;
  matches: ComputedRef<CellCoord[]>;
  current: ComputedRef<CellCoord | null>;
  goOnAfter: (cell: CellCoord) => void;
  saveEdit: (before: readonly SpreadsheetSheet[], after: SpreadsheetSheet[]) => Promise<void>;
}

/** How the last replace went: the cells it replaced, the formulas it left alone because they would not read, and the cells it left as their sheet locks them. */
export interface ReplaceCount {
  replaced: number;
  refused: number;
  locked: number;
}

export function useReplace(sources: ReplaceSources) {
  const replacement = ref("");
  const lastCount = ref<ReplaceCount | null>(null);
  // The count speaks of the last replace only; a new query or option starts another. Run at once, so a
  // change made just before a replace cannot clear that replace's count afterwards.
  watch(
    [sources.query, sources.options, replacement],
    () => {
      lastCount.value = null;
    },
    { flush: "sync" },
  );

  async function replaceIn(cells: readonly CellCoord[]): Promise<void> {
    const held = heldSheets(sources.editableData.value);
    if (!held || cells.length === 0) return;
    const done = replacedInSheet(held, sources.activeSheetIndex.value, cells, sources.query.value, replacement.value, sources.options.value);
    lastCount.value = { replaced: done.replaced, refused: done.refused, locked: done.locked };
    if (done.replaced > 0) await sources.saveEdit(held, done.sheets);
  }

  /** Replaces in the current match, then makes the next one current, as Excel's Replace does. */
  async function replaceCurrent(): Promise<void> {
    const cell = sources.current.value;
    if (!cell) return;
    sources.goOnAfter(cell);
    await replaceIn([cell]);
  }

  const replaceAll = () => replaceIn(sources.matches.value);

  return { replacement, lastCount, replaceCurrent, replaceAll };
}
