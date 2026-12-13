// Data tables a workbook gives that are not drawn, for the reply to whoever wrote them: one that cannot be
// read, and one whose result cells hold something, that overlaps a table drawn before it, or that would take
// the workbook past its calculations for data tables. The card shows nothing in their result cells.

import { readDataTables } from "agentcalc/internal/dataTables";
import { plannedTables } from "agentcalc/internal/dataTableFill";
import { ERROR_SAMPLES } from "./listedFew";
import { cutText } from "./cutText";
import { engineSheetsOf } from "./engineSheets";
import { sampleList, type StyleProblems } from "./styleProblems";
import type { SpreadsheetSheet } from "./types";

/** Every problem of the workbook's data tables: `S: data table 2: …` for one not read, `S: data table at C2:D5: …` for one not drawn. */
export function dataTableProblems(sheets: readonly SpreadsheetSheet[]): StyleProblems {
  const unread = sheets.flatMap((sheet) => readDataTables(sheet.dataTables).problems.map((problem) => `${cutText(sheet.name)}: ${problem}`));
  const { skipped } = plannedTables(engineSheetsOf(sheets));
  const undrawn = skipped.map(({ sheet, table, reason }) => `${cutText(sheets[sheet]?.name ?? "")}: data table at ${table.range}: ${reason}`);
  const found = [...unread, ...undrawn];
  return { count: found.length, samples: found.slice(0, ERROR_SAMPLES) };
}

/** The reply's sentence about them, or "" when there are none. */
export function dataTableProblemsNote(found: StyleProblems): string {
  return found.count === 0 ? "" : ` ${found.count} data table problem(s): ${sampleList(found)}.`;
}
