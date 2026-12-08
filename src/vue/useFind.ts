// The find box: the cells matching its query, which of them is current, and stepping between them.

import { computed, ref, shallowRef, watch, type ComputedRef } from "vue";
import { findMatches, indexAfter, stepMatch, type MatchOptions } from "./findCells";
import type { CellCoord } from "./sheetHeadings";

export interface FindSources {
  /** The shown sheet's text and stored cells (useActiveCalculation.ts). */
  texts: ComputedRef<string[][]>;
  storedData: ComputedRef<readonly (readonly unknown[])[]>;
  /** Rows a filter hides (filterView.ts); their cells are not matched, since they are not on the card. */
  hiddenRows: ComputedRef<ReadonlySet<number>>;
}

export function useFind({ texts, storedData, hiddenRows }: FindSources) {
  const query = ref("");
  const matchCase = ref(false);
  const wholeCell = ref(false);
  // While replacing, a cell is found by what it stores, so every match shown is one a replace can change.
  const inContents = ref(false);
  const options = computed((): MatchOptions => ({ matchCase: matchCase.value, wholeCell: wholeCell.value }));
  const currentIndex = ref(0);
  // After a replace the find goes on from the cell replaced, through each recalculation its save brings.
  const resumeAfter = shallowRef<CellCoord | null>(null);
  // The texts are read only while there is a query, so an unused box costs no calculation.
  const matches = computed((): CellCoord[] =>
    query.value === ""
      ? []
      : findMatches(texts.value, storedData.value, query.value, options.value, inContents.value).filter(({ row }) => !hiddenRows.value.has(row)),
  );
  const current = computed((): CellCoord | null => matches.value[currentIndex.value] ?? null);
  watch([query, options, inContents], () => {
    resumeAfter.value = null;
  });
  watch(matches, (found) => {
    currentIndex.value = resumeAfter.value ? indexAfter(found, resumeAfter.value) : 0;
  });
  const step = (direction: 1 | -1) => {
    resumeAfter.value = null;
    currentIndex.value = stepMatch(currentIndex.value, matches.value.length, direction);
  };
  /** Makes the match after `cell` current, now and as the matches change with the replace's save. */
  const goOnAfter = (cell: CellCoord) => {
    resumeAfter.value = cell;
    currentIndex.value = indexAfter(matches.value, cell);
  };
  const clear = () => {
    query.value = "";
  };
  return { query, matchCase, wholeCell, inContents, options, matches, currentIndex, current, step, goOnAfter, clear };
}
