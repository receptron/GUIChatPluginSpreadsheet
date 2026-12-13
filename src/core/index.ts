// The plugin without UI components: `@gui-chat-plugin/spreadsheet/core`, which the package root re-exports whole.

// Export plugin-specific types
export type {
  SpreadsheetCell,
  SpreadsheetCellValue,
  StorableCell,
  SpreadsheetSheet,
  SpreadsheetToolData,
  SpreadsheetArgs,
  SpreadsheetEditArgs,
  SpreadsheetEdit,
  SpreadsheetEditCell,
  CsvSheet,
  CsvSource,
  JsonSheet,
  SimulationDistributionName,
  SpreadsheetDispatchArgs,
  SpreadsheetFileData,
  XlsxSource,
} from "./types";
export type { SheetObjectField } from "./sheetObjectFields";

// Export plugin utilities
export { TOOL_NAME, TOOL_DEFINITION, SYSTEM_PROMPT, executeSpreadsheet, executeSpreadsheetEditCall, pluginCore } from "./plugin";

// Hosts that mount their own route for the View's dispatch call these directly
export { executeSpreadsheetDispatch, isSpreadsheetDispatchArgs } from "./dispatch";
export { isSpreadsheetArtifactPath } from "./paths";

// Another plugin (a chart) reads a calculated range of a saved workbook
export { calculatedRange, readCalculatedRange, MAX_RANGE_CELLS, type RangeCell } from "./rangeValues";

// A host that lists the callable functions in its own guidance checks the list against these
export { registeredFunctionsByCategory, isRegisteredFunction } from "./functionList";

// Export samples
export { samples } from "./samples";
