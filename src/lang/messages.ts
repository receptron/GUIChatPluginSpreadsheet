import type { SpreadsheetErrorCode } from "agentcalc/internal/spreadsheet-errors";

export interface Messages {
  untitled: string;
  sheetCount(count: number): string;
  excel: string;
  ods: string;
  odsTitle: string;
  csv: string;
  /** The CSV button's tooltip: what it downloads, and that Shift downloads formulas. */
  csvTitle: string;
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
  /** Why the cell editor will not save a locked cell on a protected sheet. */
  lockedCell: string;
  stringType: string;
  formulaType: string;
  /** What each error code means, for the tooltip on an error cell. */
  errorMeanings: Record<SpreadsheetErrorCode, string>;
  /** The cell an error cell takes its error from. */
  errorFrom(cell: string): string;
  /** The labels of the status line under a selection of several cells. */
  selectionLabels: SelectionLabels;
  /** The names of the buttons that take back the card's last edit and make it again. */
  undo: string;
  redo: string;
  /** The button that shows the replace bar under the find box, and the bar's controls. */
  findReplace: string;
  replaceWith: string;
  replace: string;
  replaceAll: string;
  matchCase: string;
  entireCell: string;
  /** How the last replace went: `replaced` cells, `refused` formulas left as written because the result would not read, and `locked` cells left as the sheet is protected. */
  replaceDone(replaced: number, refused: number, locked: number): string;
  /** The find box's placeholder and accessible name. */
  find: string;
  /** Which match is current, 1-based, of how many. */
  findPosition(current: number, total: number): string;
  findNoMatch: string;
  /** The notice over a table whose rows are shown sorted by `column`. */
  sortedNotice(column: string, direction: "ascending" | "descending"): string;
  /** The notice's button that shows the rows in stored order again. */
  showStoredOrder: string;
  /** The name of a column's filter button and menu; `filtered` when the column hides some rows. */
  filterColumn(column: string, filtered: boolean): string;
  /** The notice over a table some filter hides rows of: `shown` of the `total` data rows show. */
  filteredNotice(shown: number, total: number): string;
  /** The notice's button that takes every filter away. */
  showAllRows: string;
  /** The filter menu's search box, which narrows its list of values. */
  filterSearch: string;
  filterSelectAll: string;
  /** How the filter menu lists the empty value. */
  filterBlank: string;
  /** The note under a filter menu whose list was cut: `count` values are not listed. */
  filterMore(count: number): string;
  filterDone: string;
  /** The filter menu's condition editor: its title, a test's operator and value (`test` 1 or 2), how a second test joins, its
   *  choice for no second test, and the joins. */
  filterConditionTitle: string;
  filterConditionOperator(test: number): string;
  filterConditionValue(test: number): string;
  filterConditionJoin: string;
  filterConditionOneTest: string;
  filterConditionAnd: string;
  filterConditionOr: string;
  filterConditionApply: string;
  filterConditionRemove: string;
  /** The note under a column holding a condition: its rows show beside the ticked values. */
  filterConditionNote: string;
  /** A value's tooltip when a row shows it by meeting the condition, so it cannot be unticked. */
  filterConditionKept: string;
  /** The saved filter views' picker, and its choice for no view. */
  filterViewLabel: string;
  noFilterView: string;
  viewNamePlaceholder: string;
  saveView: string;
  deleteView: string;
  /** A slicer's button that shows every value again, and the slicer's name for a screen reader. */
  slicerClear: string;
  slicerLabel(column: string): string;
  /** The selection's buttons that copy its first row down, its first column right, and continue its leading cells as a series. */
  fillDown: string;
  fillRight: string;
  fillSeries: string;
  /** Why a paste was refused: the clipboard's block has `cells` cells, more than `max`. */
  pasteTooLarge(cells: number, max: number): string;
  /** Why a paste or fill was refused: a cell it would write is locked on a protected sheet. */
  lockedBlock: string;
  /** Why clicking a column letter did not sort: the sheet has cells merged across rows. */
  mergedRowsNoSort: string;
  /** The button after the sheet tabs that adds a sheet. */
  addSheet: string;
  /** The name of a sheet's tab menu. */
  sheetMenu(name: string): string;
  renameSheet: string;
  deleteSheet: string;
  moveSheetLeft: string;
  moveSheetRight: string;
  /** The question asked before a sheet is deleted. */
  confirmDeleteSheet(name: string): string;
  /** Why a sheet could not be renamed or deleted; `reason` is the rule's own sentence. */
  sheetEditRefused(reason: string): string;
  /** The label before the note of the cell the editor is open on. */
  cellNote: string;
  /** Why a cell is marked or a value refused, when its validation rule gives no error text of its own. */
  invalidValue: string;
  /** Said after the error when the editor refused a value. */
  valueNotSaved: string;
  /** Said after the error when the editor saved a value its rule only warns about. */
  valueSavedFlagged: string;
  /** The accessible name of a list cell's dropdown. */
  chooseValue: string;
  /** The name of a row number's or column letter's menu; `rows` names what it acts on (`5:7`, `B`). */
  headingMenu(rows: string): string;
  /** The heading menu's entries, for `n` rows or columns. */
  insertRowsAbove(n: number): string;
  insertRowsBelow(n: number): string;
  deleteRows(n: number): string;
  insertColumnsLeft(n: number): string;
  insertColumnsRight(n: number): string;
  deleteColumns(n: number): string;
  /** The button that opens or closes the field editor of the pivot drawn at `at` (`B2`). */
  pivotOpen(at: string): string;
  /** The pivot field editor's list of the source's fields, and its four areas, as Excel's PivotTable Fields pane names them. */
  pivotFieldList: string;
  pivotFilters: string;
  pivotColumns: string;
  pivotRows: string;
  pivotValues: string;
  /** What an empty area of the pivot field editor shows. */
  pivotDropHere: string;
  pivotHint: string;
  /** The label of a value field's function menu. */
  pivotFunctionOf(field: string): string;
}

export interface SelectionLabels {
  count: string;
  sum: string;
  average: string;
  min: string;
  max: string;
  errors: string;
}
