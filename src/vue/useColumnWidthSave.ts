// Saving a column width the card's drag chose (columnWidthWrite.ts), recorded as a layout step of the card's undo (editHistory.ts).

import type { Ref } from "vue";
import { withSheetColumnWidth } from "../core/columnWidthWrite";
import { readSheets } from "../core/sheetGuards";
import type { SpreadsheetSheet } from "../core/types";

export interface ColumnWidthSaveSources {
  editableData: Ref<string>;
  persistSheets: (sheets: SpreadsheetSheet[]) => Promise<void>;
  /** Told of each saved width, the sheets before it and after, so it can be undone. */
  recordEdit: (before: SpreadsheetSheet[] | null, after: SpreadsheetSheet[] | null) => void;
}

export function useColumnWidthSave({ editableData, persistSheets, recordEdit }: ColumnWidthSaveSources) {
  /** Writes column `col` of sheet `sheetIndex` at `width_px` (null: its content's width); nothing when it cannot be written. */
  function saveColumnWidth(sheetIndex: number, col: number, width_px: number | null): void {
    try {
      const before = readSheets(JSON.parse(editableData.value));
      const after = before === null ? null : withSheetColumnWidth(before, sheetIndex, col, width_px);
      if (before === null || after === null) return;
      editableData.value = JSON.stringify(after, null, 2);
      recordEdit(before, after);
      void persistSheets(after);
    } catch (error) {
      console.error("Failed to save the column width:", error);
    }
  }
  return { saveColumnWidth };
}
