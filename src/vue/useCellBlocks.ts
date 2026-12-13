// Paste, fill down / right and fill series on the card. Each writes its whole block through the path a
// cell edit takes (the editors' JSON, then one save), so the block is one change to the workbook and one undo step;
// a block that would write a cell a protected sheet locks is refused whole, as Excel refuses it.

import type { ComputedRef, Ref } from "vue";
import type { SpreadsheetSheet, StorableCell } from "../core/types";
import { readSheets } from "../core/sheetGuards";
import { protectionOf } from "../core/sheetProtection";
import { normalizeData } from "agentcalc/internal/index";
import { errorMessage as formatErrorMessage } from "agentcalc/internal/guards";
import type { Messages } from "../lang/messages";
import { effectiveWrites, withCellsWritten, writesLockedCell, type CellWrite } from "./cellBlocks";
import { copyFillWrites, fillLines, fillRange, type FillDirection } from "./cellFill";
import { MAX_PASTE_CELLS, pasteWrites, pastedBlock } from "./cellPaste";
import { seriesWrites } from "./fillSeries";
import type { CellRange } from "./selection";
import type { CellCoord } from "./sheetHeadings";

export interface CellBlockSources {
  editableData: Ref<string>;
  activeSheetIndex: Ref<number>;
  persistSheets: (sheets: SpreadsheetSheet[]) => Promise<void>;
  /** Told of each written block, the sheets before it and after, so it can be undone. */
  recordEdit: (before: SpreadsheetSheet[] | null, after: SpreadsheetSheet[] | null) => void;
  messages: Ref<Messages>;
  /** The cell the editor is open on, null when it is closed; the selection, null for that cell alone. */
  editingCell: Ref<CellCoord | null>;
  selection: ComputedRef<CellRange | null>;
  hiddenRows: ComputedRef<ReadonlySet<number>>;
  /** Whether a date written as text reads day first (`1/2/2025` as 1 February), as the card's locale reads it. */
  dayFirst: ComputedRef<boolean>;
  /** Opens the editor on a cell again, so it shows what a write left there, and selects to `focus`. */
  reopen: (cell: CellCoord, focus: CellCoord | null) => Promise<void>;
}

/** The selection's corner across from the editing cell, which a reopened editor selects to again. */
const focusOf = (cell: CellCoord, range: CellRange | null): CellCoord | null =>
  range ? { row: cell.row === range.top ? range.bottom : range.top, col: cell.col === range.left ? range.right : range.left } : null;

export function useCellBlocks(sources: CellBlockSources) {
  const { editableData, activeSheetIndex, persistSheets, recordEdit, messages, editingCell, selection, hiddenRows, dayFirst, reopen } = sources;

  /** The workbook with the writes `plan` answers for the shown sheet's cells made; "locked" when one lands on a locked
   *  cell, which refuses them all; null when it writes nothing. */
  function writtenSheets(plan: (data: StorableCell[][]) => CellWrite[]): SpreadsheetSheet[] | "locked" | null {
    const sheets = readSheets(JSON.parse(editableData.value));
    const sheet = sheets?.[activeSheetIndex.value];
    if (!sheets || !sheet) return null;
    const data = normalizeData(sheet.data);
    const planned = plan(data);
    if (writesLockedCell(protectionOf(sheet), planned)) return "locked";
    const writes = effectiveWrites(data, planned);
    if (writes.length === 0) return null;
    sheet.data = withCellsWritten(data, writes);
    return sheets;
  }

  /** Writes the block `plan` answers as one save; answers whether anything was written. */
  function writeBlock(plan: (data: StorableCell[][]) => CellWrite[]): boolean {
    const cell = editingCell.value;
    try {
      const before = readSheets(JSON.parse(editableData.value));
      const sheets = cell ? writtenSheets(plan) : null;
      if (sheets === "locked") alert(messages.value.lockedBlock);
      if (!cell || !sheets || sheets === "locked") return false;
      const focus = focusOf(cell, selection.value);
      editableData.value = JSON.stringify(sheets, null, 2);
      recordEdit(before, readSheets(sheets));
      void persistSheets(sheets);
      void reopen(cell, focus);
      return true;
    } catch (error) {
      alert(messages.value.invalidJsonAlert(formatErrorMessage(error, messages.value.unknownError)));
      return false;
    }
  }

  /** Pastes tab-separated text with its top-left cell at the selection's; answers whether it was the card's to paste. */
  function paste(text: string, html = ""): boolean {
    const cell = editingCell.value;
    if (!cell || (text === "" && html === "")) return false;
    const { rows, cellCount } = pastedBlock(text, html);
    if (cellCount > MAX_PASTE_CELLS) {
      alert(messages.value.pasteTooLarge(cellCount, MAX_PASTE_CELLS));
      return true;
    }
    if (rows.length === 0) return false;
    const range = selection.value;
    writeBlock((data) => pasteWrites(data, rows, range ? { row: range.top, col: range.left } : cell, hiddenRows.value));
    return true;
  }

  /** Copies the selection's first row down (first column right), or the cell above (left of) a single cell into it. */
  function fill(direction: FillDirection): boolean {
    const cell = editingCell.value;
    const range = cell ? fillRange(selection.value, cell, direction) : null;
    if (!range) return false;
    return writeBlock((data) => copyFillWrites(data, fillLines(range, direction, hiddenRows.value)));
  }

  /** Continues the leading cells of each column of the selection down, or of each row right when it is wider than tall. */
  function fillSeries(): boolean {
    const range = selection.value;
    if (!range) return false;
    const direction: FillDirection = range.right - range.left > range.bottom - range.top ? "right" : "down";
    return writeBlock((data) => fillLines(range, direction, hiddenRows.value).flatMap((line) => seriesWrites(data, line, dayFirst.value)));
  }

  return { paste, fill, fillSeries };
}
