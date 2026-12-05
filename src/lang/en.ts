import type { Messages } from "./messages";

const en: Messages = {
  untitled: "Spreadsheet",
  sheetCount: (count) => (count === 1 ? "1 sheet" : `${count} sheets`),
  excel: "Excel",
  valuePlaceholder: "Value",
  valueOrFormulaPlaceholder: "Value or Formula (e.g., 100 or SUM(B2:B11))",
  formatPlaceholder: "Format (e.g., $#,##0.00)",
  loading: "Loading spreadsheet...",
  noData: "No spreadsheet data available",
  editData: "Edit Spreadsheet Data",
  applyChanges: "Apply Changes",
  dataMustBeArray: "Data must be an array of sheets",
  loadFailed: (error) => `Failed to load spreadsheet: ${error}`,
  saveFailed: (error) => `Failed to save spreadsheet: ${error}`,
  fileChangedElsewhere:
    "This spreadsheet was changed elsewhere. Your edits in Edit Spreadsheet Data are not applied yet; applying them asks whether to keep that change or replace it.",
  saveConflict: "Your edit was not saved: this spreadsheet was changed elsewhere after you opened it.",
  useFileVersion: "Use the saved version",
  overwriteWithMine: "Save my edit over it",
  cellEditorClosedByChange: "This spreadsheet was changed elsewhere, so the cell editor was closed. Click the cell again to edit it.",
  invalidJsonAlert: (error) => `Invalid JSON format: ${error}`,
  unknownError: "Unknown error",
  update: "Update",
  stringType: "String",
  formulaType: "Formula",
  errorMeanings: {
    "#DIV/0!": "a number is divided by zero or by an empty cell",
    "#N/A": "a value is not available, often a lookup that found no match",
    "#VALUE!": "a value has the wrong type, such as text where a number is needed",
    "#REF!": "a reference points to a cell that does not exist, or cells read each other in a loop",
    "#NAME?": "a name in the formula is not recognized: a misspelled function or an undefined name",
    "#NUM!": "a number is out of range, or a calculation found no answer",
    "#NULL!": "two ranges that do not intersect",
    "#SPILL!": "the result needs more cells than are free: something is in the way",
    "#CALC!": "the calculation has no result, such as an empty array",
    "#ERROR!": "the formula could not be read",
  },
  errorFrom: (cell) => `Takes its error from ${cell}.`,
  selectionLabels: { count: "Count", sum: "Sum", average: "Average", min: "Min", max: "Max", errors: "Errors" },
};

export default en;
