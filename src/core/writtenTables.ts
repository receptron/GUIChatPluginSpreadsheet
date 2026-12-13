// The tables the Excel download writes as table parts: those whose names Excel holds and that meet none of their
// sheet's merged blocks, spills or drawn data tables, which Excel does not let a table overlap. Pure: the spills come in.

import type { SheetData } from "agentcalc/internal/index";
import { plannedTables } from "agentcalc/internal/dataTableFill";
import type { DataTable } from "agentcalc/internal/dataTables";
import { tableSetOf, type Table } from "agentcalc/internal/tables";
import { isWritableTable, type CellArea } from "../vue/xlsxTables";
import { engineSheetsOf } from "./engineSheets";
import { readMerges } from "./mergedCells";
import type { SpreadsheetSheet } from "./types";

/** Each sheet's drawn data tables, in sheet order. */
export function drawnTables(sheets: readonly SpreadsheetSheet[]): DataTable[][] {
  const { drawn } = plannedTables(engineSheetsOf(sheets));
  return sheets.map((_, index) => drawn.filter((placed) => placed.sheet === index).map((placed) => placed.table));
}

/** What a table on `sheet` must not meet to be written: its merged blocks, its `spills` and its drawn `dataTables`. */
export const obstaclesOn = (sheet: SpreadsheetSheet, spills: readonly CellArea[], dataTables: readonly DataTable[]): CellArea[] => [
  ...readMerges(sheet.merges).blocks,
  ...spills,
  ...dataTables.map((table) => table.block),
];

/** The tables of `engineSheets` written as table parts, each sheet's in sheet order, each sheet's `obstacles` by its place. */
export function writtenTables(engineSheets: readonly SheetData[], obstacles: readonly (readonly CellArea[])[]): Table[][] {
  const sheetIndex = (table: Table): number => engineSheets.findIndex((sheet) => sheet.name.toUpperCase() === table.sheet.toUpperCase());
  const written = [...tableSetOf(engineSheets).tables.values()].filter((table) => isWritableTable(table, obstacles[sheetIndex(table)] ?? []));
  return engineSheets.map((_, index) => written.filter((table) => sheetIndex(table) === index));
}
