/**
 * Spreadsheet Plugin - Core (Framework-agnostic)
 *
 * This module exports the core plugin logic without UI components.
 * Import from "@gui-chat-plugin/spreadsheet" or "@gui-chat-plugin/spreadsheet/core"
 */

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
  SpreadsheetDispatchArgs,
  SpreadsheetFileData,
  XlsxSource,
} from "./types";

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
