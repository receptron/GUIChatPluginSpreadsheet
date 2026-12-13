// What an opened sheet cut at the rows it loaded (importCellBudget.ts) keeps of what reaches past them: ranges end at
// the last loaded row, and what would write past it is left out, so recalculating never grows the sheet. Pure.

import { parseRangeBounds, parseSingleCellRef } from "agentcalc/internal/formulaRefs";
import { isRecord } from "agentcalc/internal/guards";
import { indexToColumn } from "agentcalc/internal/parser";
import { EXCEL_ROWS, isAreaOnExcelGrid, isOnExcelGrid } from "agentcalc/internal/excelGrid";
import type { TableSpec } from "agentcalc/internal/types";
import type { SpreadsheetSheet } from "./types";

/** A data table's least rows: its formula row and one result row; an Excel table's: its header and one data row. */
const DATA_TABLE_LEAST_ROWS = 2;
const EXCEL_TABLE_LEAST_ROWS = 2;

/** `range` cut to the rows 1 to `loadedRows`; null when fewer than `leastRows` of its rows are left, or when a corner
 *  is off Excel's grid. A range that is not an A1 range is left as it is. */
export function clippedRange(range: string, loadedRows: number, leastRows = 1): string | null {
  const bounds = parseRangeBounds(range);
  if (bounds === null || !isRowCount(loadedRows)) return range;
  if (!isAreaOnExcelGrid(bounds) || bounds.startRow > bounds.endRow) return null;
  if (bounds.endRow <= loadedRows) return range;
  if (loadedRows - bounds.startRow + 1 < leastRows) return null;
  return `${bounds.sheetPrefix}${indexToColumn(bounds.startCol)}${bounds.startRow}:${indexToColumn(bounds.endCol)}${loadedRows}`;
}

/** Whether `rows` is a count of rows a sheet can load: a whole number from 0 to Excel's last row. */
const isRowCount = (rows: number): boolean => Number.isSafeInteger(rows) && rows >= 0 && rows <= EXCEL_ROWS;

/** Whether the cell `address` names, read as the data-table and scenario readers read it, lies in the loaded rows; an
 *  address that is no cell is left to its reader. */
const isLoadedCell = (address: unknown, loadedRows: number): boolean => {
  const written = typeof address === "string" ? address.trim().replace(/\$/g, "").toUpperCase() : "";
  const cell = written.includes(":") || !isOnExcelGrid(written) ? null : parseSingleCellRef(written);
  return cell === null || cell.row < loadedRows;
};

/** A data table entry with its range cut; none when no result row is left or an input cell is past the cut, as
 *  Excel would then write its values into rows the cut left out. Any other entry is left as it is. */
function clippedTable(table: unknown, loadedRows: number): unknown[] {
  if (!isRecord(table) || typeof table["range"] !== "string") return [table];
  if (!isLoadedCell(table["rowInput"], loadedRows) || !isLoadedCell(table["columnInput"], loadedRows)) return [];
  const range = clippedRange(table["range"], loadedRows, DATA_TABLE_LEAST_ROWS);
  return range === null ? [] : [{ ...table, range }];
}

/** An Excel table cut at the last loaded row, its totals row gone with the rows cut; none when no data row is left. */
function clippedExcelTable(table: TableSpec, loadedRows: number): TableSpec[] {
  const range = clippedRange(table.range, loadedRows, EXCEL_TABLE_LEAST_ROWS);
  if (range === null) return [];
  return range === table.range ? [table] : [{ name: table.name, range }];
}

/** A merge cut at the last loaded row; none when only one cell of it is left. */
function clippedMerge(merge: string, loadedRows: number): string[] {
  const range = clippedRange(merge, loadedRows);
  const bounds = range === null ? null : parseRangeBounds(range);
  if (range === null || bounds === null) return range === null ? [] : [range];
  return bounds.startRow === bounds.endRow && bounds.startCol === bounds.endCol ? [] : [range];
}

/** A scenario as it stands, or none when one of its changing cells is past the cut: writing it in would grow the sheet. */
function clippedScenario(scenario: unknown, loadedRows: number): unknown[] {
  const values = isRecord(scenario) ? scenario["values"] : undefined;
  return isRecord(values) && Object.keys(values).some((address) => !isLoadedCell(address, loadedRows)) ? [] : [scenario];
}

/** Frozen rows stopped at the last loaded row; anything else is left as it is. */
function clippedFreeze(freeze: unknown, loadedRows: number): unknown {
  if (!isRecord(freeze) || typeof freeze["rows"] !== "number" || freeze["rows"] <= loadedRows) return freeze;
  return { ...freeze, rows: loadedRows };
}

const ROW_SPAN = /^(\d+)(?::(\d+))?$/;

/** A `rows` entry cut at the last loaded row: none when it starts past it. Any other entry is left as it is. */
function clippedRowEntry(entry: unknown, loadedRows: number): unknown[] {
  const span = isRecord(entry) && typeof entry["row"] === "string" ? ROW_SPAN.exec(entry["row"]) : null;
  if (!isRecord(entry) || span === null) return [entry];
  const [first, last] = [Number(span[1]), Number(span[2] ?? span[1])];
  if (first > loadedRows) return [];
  if (last <= loadedRows) return [entry];
  return [{ ...entry, row: first === loadedRows ? String(first) : `${first}:${loadedRows}` }];
}

/** `value` through `clip` when it is a list, undefined when nothing is left; anything else is left as it is. */
function clippedList(value: unknown, clip: (item: unknown) => unknown[]): unknown {
  if (!Array.isArray(value)) return value;
  const kept = value.flatMap(clip);
  return kept.length === 0 ? undefined : kept;
}

/** `sheet` as its first `loadedRows` rows keep it: its array formulas, data tables, Excel tables, row entries and
 *  frozen rows cut there. */
export function withinLoadedRows(sheet: SpreadsheetSheet, loadedRows: number): SpreadsheetSheet {
  if (!isRowCount(loadedRows)) return sheet;
  const { arrayFormulas, dataTables, tables, merges, rows, freeze, scenarios, ...rest } = sheet;
  const arrays = arrayFormulas?.flatMap((range) => clippedRange(range, loadedRows) ?? []) ?? [];
  const dataTablesKept = clippedList(dataTables, (table) => clippedTable(table, loadedRows));
  const tablesKept = tables?.flatMap((table) => clippedExcelTable(table, loadedRows)) ?? [];
  const mergesKept = merges?.flatMap((merge) => clippedMerge(merge, loadedRows)) ?? [];
  const scenariosKept = clippedList(scenarios, (scenario) => clippedScenario(scenario, loadedRows));
  const entries = clippedList(rows, (entry) => clippedRowEntry(entry, loadedRows));
  return {
    ...rest,
    ...(arrays.length === 0 ? {} : { arrayFormulas: arrays }),
    ...(dataTablesKept === undefined ? {} : { dataTables: dataTablesKept }),
    ...(tablesKept.length === 0 ? {} : { tables: tablesKept }),
    ...(mergesKept.length === 0 ? {} : { merges: mergesKept }),
    ...(entries === undefined ? {} : { rows: entries }),
    ...(scenariosKept === undefined ? {} : { scenarios: scenariosKept }),
    ...(freeze === undefined ? {} : { freeze: clippedFreeze(freeze, loadedRows) }),
  };
}

/** `sheets` with each one the import report says was cut kept to the rows it loaded. */
export function withinLoadedRowsOf(
  sheets: readonly SpreadsheetSheet[],
  report: readonly { name: string; rows: number; totalRows: number }[],
): SpreadsheetSheet[] {
  const loaded = new Map(report.filter((sheet) => sheet.rows < sheet.totalRows).map((sheet) => [sheet.name, sheet.rows]));
  return sheets.map((sheet) => {
    const rows = loaded.get(sheet.name);
    return rows === undefined ? sheet : withinLoadedRows(sheet, rows);
  });
}
