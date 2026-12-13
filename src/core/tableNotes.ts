// The workbook's Excel tables, for the reply to the agent that wrote them: each table, its range and its column names, so
// the agent writes structured references with the names the header row really gives, and the tables that cannot be used.

import { indexToColumn } from "agentcalc/internal/parser";
import { lastColOf, lastRowOf, tableSetOf, tableSpecsOf, type Table } from "agentcalc/internal/tables";
import { engineSheetsOf } from "./engineSheets";
import type { SpreadsheetSheet } from "./types";

/** How many tables the reply lists; the rest are counted. */
export const TABLES_LISTED = 20;

/** The tables of a workbook as the reply tells them. */
export interface TableListing {
  /** Each usable table: `Sales on "Data" A1:C10 (columns Region, Amount; a totals row)`. */
  listed: string[];
  /** Each table that cannot be used, with why. */
  problems: string[];
}

const a1 = (row: number, col: number): string => `${indexToColumn(col)}${row + 1}`;

/** One table as the reply lists it. */
function tableText(table: Table): string {
  const range = `${a1(table.headerRow, table.firstCol)}:${a1(lastRowOf(table), lastColOf(table))}`;
  const totals = table.totalsRow === null ? "" : "; a totals row";
  return `${table.name} on "${table.sheet}" ${range} (columns ${table.columns.join(", ")}${totals})`;
}

/** One sentence for each sheet whose `tables` holds an entry that is not `{ name, range, totalsRow? }`. */
function malformedEntries(sheets: readonly SpreadsheetSheet[]): string[] {
  return sheets.flatMap((sheet) => {
    const tables: unknown = sheet.tables;
    if (tables === undefined) return [];
    if (!Array.isArray(tables)) return [`sheet "${sheet.name}": tables is not a list`];
    const skipped = tables.length - tableSpecsOf(tables).length;
    return skipped === 0 ? [] : [`sheet "${sheet.name}": ${skipped} entr${skipped === 1 ? "y is" : "ies are"} not { name, range, totalsRow? }`];
  });
}

/** The workbook's tables and its unusable ones. */
export function tableListing(sheets: readonly SpreadsheetSheet[]): TableListing {
  const { tables, problems } = tableSetOf(engineSheetsOf(sheets));
  return {
    listed: Array.from(tables.values(), tableText),
    problems: [...malformedEntries(sheets), ...problems.map(({ name, sheet, reason }) => `${name} on sheet "${sheet}" (${reason})`)],
  };
}

/** `items` joined, at most TABLES_LISTED of them, the rest counted. */
function cappedList(items: readonly string[]): string {
  const more = items.length > TABLES_LISTED ? `; and ${items.length - TABLES_LISTED} more` : "";
  return items.slice(0, TABLES_LISTED).join("; ") + more;
}

/** The reply's sentences about the tables, or "" when the workbook has none. */
export function tableListingNote({ listed, problems }: TableListing): string {
  const tables = listed.length === 0 ? "" : ` Tables: ${cappedList(listed)}.`;
  const refused = problems.length === 0 ? "" : ` These tables could not be used, and structured references to them show #NAME?: ${cappedList(problems)}.`;
  return tables + refused;
}
