// The active sheet calculated and rendered as the HTML table the View shows.

import { computed, type Ref } from "vue";
import * as XLSX from "xlsx";
import type { SpreadsheetSheet } from "../core/types";
import { SpreadsheetEngine, prefersDayFirst, type SheetData } from "agentcalc/internal/index";
import type { CalculatedSheet } from "agentcalc/internal/types";
import type { Messages } from "../lang/messages";
import { errorMarks, withErrorMarks } from "./errorCells";
import { noteTexts, withNoteMarks } from "./noteCells";
import { readCellNotes } from "../core/cellNotes";
import { withSparklines } from "./sparklineCells";
import { errorMessage as formatErrorMessage } from "agentcalc/internal/guards";
import { calculateWith } from "agentcalc/internal/customFunctions";
import { escapeHtml } from "./htmlText";
import { TABLE_ID, withHeadings } from "./sheetHeadings";
import { shownWorksheet } from "./shownSheet";
import { withMerges } from "./worksheetMerges";
import type { useCustomFunctions } from "./useCustomFunctions";
import { engineSheetsOf, toEngineSheet } from "../core/engineSheets";
import { namesWriter } from "../core/workbookCells";

/** What the table is rendered from. */
export interface RenderedTableSources {
  resolvedSheets: Ref<SpreadsheetSheet[]>;
  activeSheetIndex: Ref<number>;
  customFunctions: ReturnType<typeof useCustomFunctions>;
  locale: Ref<string>;
  /** The View's messages, for the tooltips on error cells. */
  messages: Ref<Messages>;
  /** The workbook for the engine with the rows its filters hide (useShownCalculation.ts); null to read it as stored. */
  engineSheets?: Ref<SheetData[] | null>;
}

export function useRenderedTable({ resolvedSheets, activeSheetIndex, customFunctions, locale, messages, engineSheets }: RenderedTableSources) {
  // Create spreadsheet engine instance
  const engine = new SpreadsheetEngine();

  // Calculate formulas in the data using the spreadsheet engine
  const calculateFormulas = (stored: SpreadsheetSheet): CalculatedSheet => {
    // If we have a sheet name, we need to find all sheets for cross-sheet references
    const allSheets = engineSheets?.value ?? engineSheetsOf(resolvedSheets.value);

    // The sheet for the engine, with the pivots it draws
    const sheet: SheetData = { ...(allSheets[resolvedSheets.value.indexOf(stored)] ?? toEngineSheet(stored)), name: stored.name || "Sheet1" };

    // Read the date order from the current locale on every calculation, so a
    // locale switch takes effect without rebuilding the engine.
    engine.setOptions({ preferDDMMYYYY: prefersDayFirst(locale.value) });
    return calculateWith(customFunctions.value, () => engine.calculate(sheet, allSheets));
  };

  // Render the active sheet as HTML table
  const renderedHtml = computed(() => {
    if (!resolvedSheets.value || resolvedSheets.value.length === 0) {
      return "";
    }

    const sheet = resolvedSheets.value[activeSheetIndex.value];
    if (!sheet || !sheet.data) {
      return "";
    }

    try {
      // Calculate formulas first with sheet name for cross-sheet references
      const calculated = calculateFormulas(sheet);

      const worksheet = withMerges(shownWorksheet(calculated.data), sheet.merges);

      // Generate HTML table, with column letters and row numbers around it and error cells marked
      const table = withHeadings(XLSX.utils.sheet_to_html(worksheet, { id: TABLE_ID, editable: false }));
      const writeNames = namesWriter(resolvedSheets.value.map(toEngineSheet));
      const namesWritten = (formula: string): string => writeNames(activeSheetIndex.value, formula);
      const errorSheet = { name: sheet.name, data: sheet.data, workbookSheets: resolvedSheets.value.map((each) => each.name), namesWritten };
      const marked = withErrorMarks(table, errorMarks(calculated.errorPositions ?? [], errorSheet, messages.value));
      const noted = withNoteMarks(marked, noteTexts(readCellNotes(sheet.notes).notes));
      return withSparklines(noted, calculated.sparklines ?? []);
    } catch (error) {
      console.error("Failed to render spreadsheet:", error);
      // Fed into v-html, and a caught throw can carry an object whose
      // `details` / `message` formatErrorMessage surfaces verbatim.
      return `<div class="error">Failed to render spreadsheet: ${escapeHtml(formatErrorMessage(error, "Unknown error"))}</div>`;
    }
  });

  return renderedHtml;
}
