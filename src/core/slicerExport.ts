// Which of a sheet's slicers an Excel file holds. Excel's slicers filter a table or a pivot table, so a slicer is
// written as a slicer of the table holding its column. That table's header must be on row 1, a view's header row, as
// the import reads only such tables (xlsxSlicerImport.ts). The download decides with the tables it writes; the reply
// with the workbook's usable tables whose names Excel holds, as it does not calculate where spills land. Pure.

import { indexToColumn } from "agentcalc/internal/parser";
import { lastColOf, type Table } from "agentcalc/internal/tables";
import { isPartText, type CellArea } from "../vue/xlsxTables";
import { engineSheetsOf } from "./engineSheets";
import { readSheetViews, type ViewFields } from "./filterViews";
import type { SpreadsheetSheet } from "./types";
import { drawnTables, obstaclesOn, writtenTables } from "./writtenTables";

/** Why a slicer is left out of the file: no table with its header on row 1 holds its column, or its title holds a
 *  character an Excel part does not keep as written. */
type SlicerLeftOut = "table" | "title";

/** A slicer the file holds, with the table it filters. */
interface TableSlicer {
  col: number;
  title: string | null;
  table: Table;
}

export interface SheetSlicerPlan {
  written: TableSlicer[];
  leftOut: { col: number; why: SlicerLeftOut }[];
}

const WHY: Readonly<Record<SlicerLeftOut, string>> = {
  table: "no table with its header on row 1 holds the column, and Excel's slicers filter a table",
  title: "its title holds a control character or an _xHHHH_ code, which an Excel file does not keep as written",
};

/** The table among `tables` that holds `col` with its header on row 1, if any. */
const tableHolding = (tables: readonly Table[], col: number): Table | undefined =>
  tables.find((table) => table.headerRow === 0 && table.firstCol <= col && col <= lastColOf(table));

/** The slicers of `fields` the file holds, each with its table among `tables` (the sheet's own), and those left out. */
export function slicerPlan(fields: ViewFields, tables: readonly Table[]): SheetSlicerPlan {
  const plan: SheetSlicerPlan = { written: [], leftOut: [] };
  readSheetViews(fields).slicers.forEach(({ col, title }) => {
    const table = tableHolding(tables, col);
    if (table === undefined) plan.leftOut.push({ col, why: "table" });
    else if (title !== null && !isPartText(title)) plan.leftOut.push({ col, why: "title" });
    else plan.written.push({ col, title, table });
  });
  return plan;
}

/** Each sheet's slicers the Excel download leaves out, in sheet order, given each sheet's spills by its place. */
export function slicersLeftOut(sheets: readonly SpreadsheetSheet[], spillsOf: (index: number) => readonly CellArea[]): SheetSlicerPlan["leftOut"][] {
  if (sheets.every((sheet) => readSheetViews(sheet).slicers.length === 0)) return sheets.map(() => []);
  const dataTables = drawnTables(sheets);
  const obstacles = sheets.map((sheet, index) => obstaclesOn(sheet, spillsOf(index), dataTables[index] ?? []));
  const written = writtenTables(engineSheetsOf(sheets), obstacles);
  return sheets.map((sheet, index) => slicerPlan(sheet, written[index] ?? []).leftOut);
}

/** `; the Excel download leaves out the slicers on B (…), C (…)`, or "" when it leaves none out. */
export function leftOutText(leftOut: SheetSlicerPlan["leftOut"]): string {
  const listed = leftOut.map(({ col, why }) => `${indexToColumn(col)} (${WHY[why]})`);
  return listed.length === 0 ? "" : `; the Excel download leaves out the slicer${listed.length === 1 ? "" : "s"} on ${listed.join(", ")}`;
}
