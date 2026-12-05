// The find box: the cells matching its query, which of them is current, and stepping between them.

import { computed, ref, watch, type ComputedRef } from "vue";
import { findMatches, stepMatch } from "./findCells";
import type { CellCoord } from "./sheetHeadings";

export interface FindSources {
  /** The shown sheet's text and stored cells (useActiveCalculation.ts). */
  texts: ComputedRef<string[][]>;
  storedData: ComputedRef<readonly (readonly unknown[])[]>;
}

export function useFind({ texts, storedData }: FindSources) {
  const query = ref("");
  const currentIndex = ref(0);
  // The texts are read only while there is a query, so an unused box costs no calculation.
  const matches = computed((): CellCoord[] => (query.value === "" ? [] : findMatches(texts.value, storedData.value, query.value)));
  const current = computed((): CellCoord | null => matches.value[currentIndex.value] ?? null);
  watch(matches, () => {
    currentIndex.value = 0;
  });
  const step = (direction: 1 | -1) => {
    currentIndex.value = stepMatch(currentIndex.value, matches.value.length, direction);
  };
  const clear = () => {
    query.value = "";
  };
  return { query, matches, currentIndex, current, step, clear };
}
