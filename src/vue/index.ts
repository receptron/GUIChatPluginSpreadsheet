/**
 * The spreadsheet plugin for Vue, with its card and preview components. Import it from
 * `@gui-chat-plugin/spreadsheet/vue`, and its styles from `@gui-chat-plugin/spreadsheet/style.css`.
 *
 * @module @gui-chat-plugin/spreadsheet/vue
 */

// Import styles for Vue components
import "../style.css";

import type { ToolPlugin } from "gui-chat-protocol/vue";
import type { SpreadsheetToolData, SpreadsheetArgs, SpreadsheetDispatchArgs } from "../core/types";
import { pluginCore } from "../core/plugin";
import { samples } from "../core/samples";
import SpreadsheetView from "./View.vue";
import SpreadsheetPreview from "./Preview.vue";

/** The card a result is shown in: the workbook's sheets, editable, with its downloads. Its prop is `selectedResult`. */
const View = SpreadsheetView;
/** The small preview of a result in the list of results: its title, and the sheet count of an inline workbook with more than one sheet. Its prop is `result`. */
const Preview = SpreadsheetPreview;

// ============================================================================
// Vue Plugin (with components)
// ============================================================================

/**
 * Spreadsheet plugin instance with Vue components
 */
export const plugin: ToolPlugin<SpreadsheetToolData, never, SpreadsheetArgs | SpreadsheetDispatchArgs> = {
  ...pluginCore,
  viewComponent: View,
  previewComponent: Preview,
  samples,
};

// Re-export plugin-specific types
export type {
  SpreadsheetCell,
  SpreadsheetCellValue,
  StorableCell,
  SpreadsheetSheet,
  SpreadsheetToolData,
  SpreadsheetArgs,
  SpreadsheetDispatchArgs,
} from "../core/types";

// Re-export core plugin utilities
export { TOOL_NAME, TOOL_DEFINITION, SYSTEM_PROMPT, executeSpreadsheet, pluginCore } from "../core/plugin";

export { executeSpreadsheetDispatch, isSpreadsheetDispatchArgs } from "../core/dispatch";
export { isSpreadsheetArtifactPath } from "../core/paths";

export { samples } from "../core/samples";

// Export components for direct use
export { View, Preview };

/** `{ plugin }`, the default export MulmoChat loads. */
export default { plugin };
