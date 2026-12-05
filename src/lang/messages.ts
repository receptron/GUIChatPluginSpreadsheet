import type { SpreadsheetErrorCode } from "../engine/spreadsheet-errors";

export interface Messages {
  untitled: string;
  sheetCount(count: number): string;
  excel: string;
  valuePlaceholder: string;
  valueOrFormulaPlaceholder: string;
  formatPlaceholder: string;
  loading: string;
  noData: string;
  editData: string;
  applyChanges: string;
  dataMustBeArray: string;
  loadFailed(error: string): string;
  saveFailed(error: string): string;
  fileChangedElsewhere: string;
  saveConflict: string;
  useFileVersion: string;
  overwriteWithMine: string;
  cellEditorClosedByChange: string;
  invalidJsonAlert(error: string): string;
  unknownError: string;
  update: string;
  stringType: string;
  formulaType: string;
  /** What each error code means, for the tooltip on an error cell. */
  errorMeanings: Record<SpreadsheetErrorCode, string>;
  /** The cell an error cell takes its error from. */
  errorFrom(cell: string): string;
  /** The labels of the status line under a selection of several cells. */
  selectionLabels: SelectionLabels;
  /** The find box's placeholder and accessible name. */
  find: string;
  /** Which match is current, 1-based, of how many. */
  findPosition(current: number, total: number): string;
  findNoMatch: string;
  /** The notice over a table whose rows are shown sorted by `column`. */
  sortedNotice(column: string, direction: "ascending" | "descending"): string;
  /** The notice's button that shows the rows in stored order again. */
  showStoredOrder: string;
}

export interface SelectionLabels {
  count: string;
  sum: string;
  average: string;
  min: string;
  max: string;
  errors: string;
}
