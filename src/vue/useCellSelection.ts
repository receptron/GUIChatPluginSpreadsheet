// A rectangle of cells selected by shift-clicking while the cell editor is open: from the editing cell
// to the clicked one, as in Sheets and Excel. Its status line is read from the sheet calculated without
// display formatting, so the figures are the values, not their text; a copy takes the text the card shows.

import { computed, ref, watch, type Ref } from "vue";
import type { SpreadsheetSheet } from "../core/types";
import { calculateSheet, normalizeData, prefersDayFirst, type SheetData } from "../engine";
import { calculateWith } from "../engine/customFunctions";
import type { Messages } from "../lang/messages";
import { displayTexts, rangeAsTsv } from "./copyRange";
import { isMultiCell, rangeBetween, selectionStats, selectionSummary, type CellRange, type SummaryItem } from "./selection";
import type { CellCoord } from "./sheetHeadings";
import type { useCustomFunctions } from "./useCustomFunctions";

export interface CellSelectionSources {
  resolvedSheets: Ref<SpreadsheetSheet[]>;
  activeSheetIndex: Ref<number>;
  customFunctions: ReturnType<typeof useCustomFunctions>;
  locale: Ref<string>;
  messages: Ref<Messages>;
  /** The cell the editor is open on, which anchors the selection. */
  editingCell: Ref<CellCoord | null>;
  editorOpen: Ref<boolean>;
}

const toEngineSheet = (sheet: SpreadsheetSheet): SheetData => ({ name: sheet.name, data: normalizeData(sheet.data) });

export function useCellSelection(sources: CellSelectionSources) {
  const { resolvedSheets, activeSheetIndex, customFunctions, locale, messages, editingCell, editorOpen } = sources;
  const focus = ref<CellCoord | null>(null);

  const range = computed((): CellRange | null => {
    if (!editorOpen.value || !editingCell.value || !focus.value) return null;
    const between = rangeBetween(editingCell.value, focus.value);
    return isMultiCell(between) ? between : null;
  });

  const calculateActive = (skipFormatting: boolean): unknown[][] => {
    const sheets = resolvedSheets.value.map(toEngineSheet);
    const sheet = sheets[activeSheetIndex.value];
    if (!sheet) return [];
    const options = { skipFormatting, preferDDMMYYYY: prefersDayFirst(locale.value) };
    return calculateWith(customFunctions.value, () => calculateSheet(sheet, sheets, options)).data;
  };

  // Computed lazily: the sheet is calculated a second time only while a selection is shown.
  const values = computed(() => calculateActive(true));

  /** The selection as tab-separated text, each cell as the card shows it; null with no selection. */
  const copyText = (): string | null => (range.value ? rangeAsTsv(displayTexts(calculateActive(false)), range.value) : null);

  const summary = computed((): SummaryItem[] => {
    if (!range.value) return [];
    return selectionSummary(selectionStats(values.value, range.value), messages.value.selectionLabels, locale.value);
  });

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
