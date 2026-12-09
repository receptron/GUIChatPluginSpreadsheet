// A rectangle of cells selected by shift-clicking while the cell editor is open: from the editing cell
// to the clicked one, as in Sheets and Excel. Its status line reads the values without display
// formatting, so the figures are the values, not their text; a copy takes the text the card shows.

import { computed, ref, watch, type ComputedRef, type Ref } from "vue";
import type { Messages } from "../lang/messages";
import { rangeAsTsv } from "./copyRange";
import { rowsACopyLeavesOut } from "./copiedRows";
import { withHiddenRowsEmpty } from "./filterView";
import { isMultiCell, rangeBetween, selectionStats, selectionSummary, type CellRange, type SummaryItem } from "./selection";
import type { CellCoord } from "./sheetHeadings";

export interface CellSelectionSources {
  /** The shown sheet's calculated values and shown text (useActiveCalculation.ts). */
  values: ComputedRef<unknown[][]>;
  texts: ComputedRef<string[][]>;
  activeSheetIndex: Ref<number>;
  locale: Ref<string>;
  messages: Ref<Messages>;
  /** The cell the editor is open on, which anchors the selection. */
  editingCell: Ref<CellCoord | null>;
  editorOpen: Ref<boolean>;
  /** Rows the card hides, a filter's and the layout's; the status line leaves them out, and a copy too while a filter is on (copiedRows.ts). */
  hiddenRows: ComputedRef<ReadonlySet<number>>;
  /** Whether the card's filter is on. */
  filterOn: ComputedRef<boolean>;
}

export function useCellSelection(sources: CellSelectionSources) {
  const { values, texts, activeSheetIndex, locale, messages, editingCell, editorOpen, hiddenRows, filterOn } = sources;
  const focus = ref<CellCoord | null>(null);

  const range = computed((): CellRange | null => {
    if (!editorOpen.value || !editingCell.value || !focus.value) return null;
    const between = rangeBetween(editingCell.value, focus.value);
    return isMultiCell(between) ? between : null;
  });

  const summary = computed((): SummaryItem[] => {
    if (!range.value) return [];
    const shownValues = withHiddenRowsEmpty(values.value, hiddenRows.value);
    return selectionSummary(selectionStats(shownValues, range.value), messages.value.selectionLabels, locale.value);
  });

  /** The selection as tab-separated text, each cell as the card shows it; null with no selection. */
  const copyText = (): string | null => (range.value ? rangeAsTsv(texts.value, range.value, rowsACopyLeavesOut(filterOn.value, hiddenRows.value)) : null);

  const clear = () => {
    focus.value = null;
  };
  // Moving the editor, closing it or switching sheets starts over, as a plain click does in Sheets.
  watch([editingCell, editorOpen, activeSheetIndex], clear);

  const extendTo = (cell: CellCoord) => {
    focus.value = cell;
  };

  return { range, summary, extendTo, clear, copyText };
}
