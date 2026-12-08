// The mini editor below the table: the cell it edits, what it shows for that cell, the cells a formula
// there refers to, and writing the edited cell back into the sheets.

import { computed, ref, type Ref } from "vue";
import type { SpreadsheetSheet, SpreadsheetCell } from "../core/types";
import { extractCellReferences, buildCellFromInput, normalizeData } from "../engine";
import { errorMessage as formatErrorMessage, isRecord } from "../engine/guards";
import { getArrowKeyOffset, isWithinSheetBounds } from "./keyboardNav";
import { editorFieldsFor, withStyleOf } from "./editorFields";
import { isEditableTarget } from "./editableTarget";
import { mayEditCell } from "../core/editableCell";
import { protectionOf } from "../core/sheetProtection";
import { readSheets } from "../core/sheetGuards";

/** What the mini editor works on: the editor's JSON, the sheet shown, and how a change is saved. */
export interface MiniEditorSources {
  editableData: Ref<string>;
  activeSheetIndex: Ref<number>;
  persistSheets: (sheets: SpreadsheetSheet[]) => Promise<void>;
  /** Told of each saved cell edit, the sheets before it and after, so it can be undone. */
  recordEdit: (before: SpreadsheetSheet[] | null, after: SpreadsheetSheet[] | null) => void;
}

export function useMiniEditor({ editableData, activeSheetIndex, persistSheets, recordEdit }: MiniEditorSources) {
  // Mini editor state
  const miniEditorOpen = ref(false);
  const miniEditorCell = ref<{ row: number; col: number } | null>(null);

  const miniEditorValue = ref<unknown>(null);
  const miniEditorType = ref<"number" | "string" | "object">("string");
  const miniEditorFormula = ref("");
  const miniEditorFormat = ref("");

  // Referenced cells state (for formula highlighting)
  const referencedCells = ref<{ row: number; col: number }[]>([]);
  // Whether the cell shown is locked on the sheet shown, as the data is now: it is shown, but not saved.
  const miniEditorLocked = computed(() => {
    const place = miniEditorCell.value;
    return miniEditorOpen.value && place !== null && isLocked(place.row, place.col);
  });

  /** Whether the cell is locked on the active sheet; data that does not parse locks nothing, as it cannot be saved either. */
  function isLocked(row: number, col: number): boolean {
    try {
      const sheets: unknown = JSON.parse(editableData.value);
      const sheet = Array.isArray(sheets) && isRecord(sheets[activeSheetIndex.value]) ? sheets[activeSheetIndex.value] : undefined;
      return !mayEditCell(protectionOf(sheet), row, col);
    } catch {
      return false;
    }
  }

  function openMiniEditor(rowIndex: number, colIndex: number) {
    try {
      const sheets = JSON.parse(editableData.value);
      const currentSheet = sheets[activeSheetIndex.value];

      if (!currentSheet || !currentSheet.data) {
        return;
      }

      // Normalize the data in case it's malformed
      const normalizedData = normalizeData(currentSheet.data);

      if (!normalizedData[rowIndex] || normalizedData[rowIndex][colIndex] === undefined) {
        return;
      }

      const fields = editorFieldsFor(normalizedData[rowIndex][colIndex]);
      miniEditorType.value = fields.type;
      miniEditorValue.value = fields.value;
      miniEditorFormula.value = fields.formula;
      miniEditorFormat.value = fields.format;
      referencedCells.value = fields.referencedCells;

      miniEditorCell.value = { row: rowIndex, col: colIndex };
      miniEditorOpen.value = true;
    } catch (error) {
      console.error("Failed to open mini editor:", error);
    }
  }

  function closeMiniEditor() {
    miniEditorOpen.value = false;
    miniEditorCell.value = null;
    miniEditorValue.value = null;
    miniEditorFormula.value = "";
    miniEditorFormat.value = "";
    referencedCells.value = [];
  }

  function saveMiniEditor() {
    if (!miniEditorCell.value) return;

    try {
      const before = readSheets(JSON.parse(editableData.value));
      const sheets = JSON.parse(editableData.value);
      const currentSheet = sheets[activeSheetIndex.value];

      if (!currentSheet || !currentSheet.data) return;

      const { row, col } = miniEditorCell.value;
      // Checked against the sheet as it is now: the agent may have protected it since the cell was opened.
      if (!mayEditCell(protectionOf(currentSheet), row, col)) return;

      // Normalize the data in case it's malformed
      const normalizedData = normalizeData(currentSheet.data);

      // Ensure the row exists
      while (normalizedData.length <= row) {
        normalizedData.push([]);
      }

      // Ensure the row is an array
      if (!Array.isArray(normalizedData[row])) {
        normalizedData[row] = [];
      }

      // Build the new cell value (delegates formula/number detection
      // and format attachment to the pure helper).
      const newCellValue: SpreadsheetCell = buildCellFromInput({
        type: miniEditorType.value,
        value: miniEditorValue.value,
        formula: miniEditorFormula.value,
        format: miniEditorFormat.value,
      });

      // Update the cell in normalized data
      normalizedData[row][col] = withStyleOf(normalizedData[row][col], newCellValue);

      // Update the sheet with normalized data
      currentSheet.data = normalizedData;

      // Update editableData
      editableData.value = JSON.stringify(sheets, null, 2);

      recordEdit(before, readSheets(sheets));
      // Persist to disk (if file-backed) and emit update
      void persistSheets(sheets);

      // Update referenced cells if the saved cell contains a formula
      if (typeof newCellValue.v === "string" && newCellValue.v.startsWith("=")) {
        referencedCells.value = extractCellReferences(newCellValue.v);
      } else {
        referencedCells.value = [];
      }

      // Don't close the mini editor - keep it open so user can see the updated references
    } catch (error) {
      alert(`Failed to save cell: ${formatErrorMessage(error, "Unknown error")}`);
    }
  }

  function handleKeyboardNavigation(event: KeyboardEvent) {
    if (!miniEditorOpen.value || !miniEditorCell.value) return;
    if (isEditableTarget(event.target)) return;

    const { row, col } = miniEditorCell.value;
    const next = getArrowKeyOffset(event.key, row, col);
    if (!next) return;

    try {
      const sheets = JSON.parse(editableData.value);
      if (!isWithinSheetBounds(sheets[activeSheetIndex.value], next.row, next.col)) return;
      event.preventDefault();
      openMiniEditor(next.row, next.col);
    } catch (error) {
      console.error("Failed to navigate cells:", error);
    }
  }

  return {
    miniEditorOpen,
    miniEditorCell,
    miniEditorValue,
    miniEditorType,
    miniEditorFormula,
    miniEditorFormat,
    referencedCells,
    miniEditorLocked,
    openMiniEditor,
    closeMiniEditor,
    saveMiniEditor,
    handleKeyboardNavigation,
  };
}
