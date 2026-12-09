// The mini editor below the table: the cell it edits, what it shows for that cell, the cells a formula
// there refers to, and writing the edited cell back into the sheets.

import { computed, ref, type Ref } from "vue";
import type { SpreadsheetSheet, SpreadsheetCell } from "../core/types";
import { extractCellReferences, buildCellFromInput, normalizeData } from "../engine";
import { errorMessage as formatErrorMessage, isRecord } from "../engine/guards";
import type { CellPosition } from "./keyboardNav";
import { nextCellPastMerges } from "./mergedNav";
import type { MergeBlock } from "../core/mergedCells";
import { isInGrid, storedCellAt, withCellWritten, type GridSize } from "./editableCell";
import { editorFieldsFor, withStyleOf } from "./editorFields";
import { isEditableTarget } from "./editableTarget";
import type { Verdict } from "./useValidation";
import { chosenCell } from "./validationEditor";
import { mayEditCell } from "../core/editableCell";
import { protectionOf } from "../core/sheetProtection";
import { readSheets } from "../core/sheetGuards";

/** What the mini editor works on: the editor's JSON, the sheet shown, how a change is saved, and what the cell's validation rule says of a value. */
export interface MiniEditorSources {
  editableData: Ref<string>;
  activeSheetIndex: Ref<number>;
  persistSheets: (sheets: SpreadsheetSheet[]) => Promise<void>;
  verdictOf?: (place: { row: number; col: number }, cell: SpreadsheetCell) => Verdict;
  /** Told of each saved cell edit, the sheets before it and after, so it can be undone. */
  recordEdit: (before: SpreadsheetSheet[] | null, after: SpreadsheetSheet[] | null) => void;
  /** The grid the table draws for the sheet shown: the cells the editor can open. */
  drawnGrid: () => GridSize;
  /** Whether a cell of that grid is in a row or column the table leaves out, which the arrow keys pass over. */
  isHiddenCell?: (cell: CellPosition) => boolean;
  /** The sheet shown's merged blocks, which the arrow keys step into at the top-left cell and leave whole. */
  mergedBlocks?: () => readonly MergeBlock[];
}

const ACCEPTED: Verdict = { kind: "accepted" };

export function useMiniEditor({
  editableData,
  activeSheetIndex,
  persistSheets,
  verdictOf,
  recordEdit,
  drawnGrid,
  isHiddenCell = () => false,
  mergedBlocks = () => [],
}: MiniEditorSources) {
  // Mini editor state
  const miniEditorOpen = ref(false);
  const miniEditorCell = ref<{ row: number; col: number } | null>(null);

  const miniEditorValue = ref<unknown>(null);
  const miniEditorType = ref<"number" | "string" | "object">("string");
  const miniEditorFormula = ref("");
  const miniEditorFormat = ref("");

  // Referenced cells state (for formula highlighting)
  const referencedCells = ref<{ row: number; col: number }[]>([]);
  // What the cell's validation rule said of the last value saved there.
  const miniEditorVerdict = ref<Verdict>(ACCEPTED);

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

      if (!currentSheet || !currentSheet.data || !isInGrid(drawnGrid(), rowIndex, colIndex)) {
        return;
      }

      const fields = editorFieldsFor(storedCellAt(normalizeData(currentSheet.data), rowIndex, colIndex));
      miniEditorType.value = fields.type;
      miniEditorValue.value = fields.value;
      miniEditorFormula.value = fields.formula;
      miniEditorFormat.value = fields.format;
      referencedCells.value = fields.referencedCells;

      miniEditorCell.value = { row: rowIndex, col: colIndex };
      miniEditorVerdict.value = ACCEPTED;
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
    miniEditorVerdict.value = ACCEPTED;
  }

  /** Write `edited` into the edited cell, keeping the style of the cell it replaces, unless its validation rule refuses it. */
  function writeCell(edited: SpreadsheetCell) {
    const place = miniEditorCell.value;
    // Checked against the sheet as it is now, before the rule: the agent may have protected it since the cell was opened.
    if (place === null || isLocked(place.row, place.col)) return;
    const verdict = verdictOf?.(place, edited) ?? ACCEPTED;
    miniEditorVerdict.value = verdict;
    if (verdict.kind === "refused") return;

    try {
      const before = readSheets(JSON.parse(editableData.value));
      const sheets = JSON.parse(editableData.value);
      const currentSheet = sheets[activeSheetIndex.value];

      if (!currentSheet || !currentSheet.data) return;

      const { row, col } = place;

      // Normalize the data in case it's malformed
      const normalizedData = normalizeData(currentSheet.data);

      currentSheet.data = withCellWritten(normalizedData, { row, col }, withStyleOf(storedCellAt(normalizedData, row, col), edited));

      // Update editableData
      editableData.value = JSON.stringify(sheets, null, 2);

      recordEdit(before, readSheets(sheets));
      // Persist to disk (if file-backed) and emit update
      void persistSheets(sheets);

      // Update referenced cells if the saved cell contains a formula
      if (typeof edited.v === "string" && edited.v.startsWith("=")) {
        referencedCells.value = extractCellReferences(edited.v);
      } else {
        referencedCells.value = [];
      }

      // Don't close the mini editor - keep it open so user can see the updated references
    } catch (error) {
      alert(`Failed to save cell: ${formatErrorMessage(error, "Unknown error")}`);
    }
  }

  // The fields as typed: formula and number detection and the format are the pure helper's.
  function saveMiniEditor() {
    writeCell(
      buildCellFromInput({
        type: miniEditorType.value,
        value: miniEditorValue.value,
        formula: miniEditorFormula.value,
        format: miniEditorFormat.value,
      }),
    );
  }

  /** Save a choice from a list's dropdown or a checkbox as the cell's value, in the format the editor shows. */
  function saveChoice(choice: string | number | boolean) {
    writeCell(chosenCell(choice, miniEditorFormat.value));
  }

  function handleKeyboardNavigation(event: Pick<KeyboardEvent, "key" | "target" | "preventDefault">) {
    if (!miniEditorOpen.value || !miniEditorCell.value) return;
    if (isEditableTarget(event.target)) return;

    const from = miniEditorCell.value;
    try {
      const next = nextCellPastMerges(event.key, from, drawnGrid(), isHiddenCell, mergedBlocks());
      if (!next) return;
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
    saveChoice,
    miniEditorVerdict,
    handleKeyboardNavigation,
  };
}
