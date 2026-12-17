// What the Download writes for one of a sheet's pivots as an Excel pivot table (xlsxPivotTables.ts): its source
// trimmed of blank edges as the pivot reads it, the source's fields with the items of each placed field, the row,
// column, page and data fields by place, and the location of the table it drew. Null for a pivot Excel's pivot table
// cannot describe (MEDIAN, a date group, a base item the source lacks) or one that drew nothing; it stays as its values. Pure.

import { cellIdentity, compareForSort } from "agentcalc/internal/functions/array-functions-math";
import { indexToColumn } from "agentcalc/internal/parser";
import { parseRangeBounds } from "agentcalc/internal/formulaRefs";
import type { PivotTable } from "agentcalc/internal/pivotSpec";
import type { SpillArea } from "agentcalc/internal/spillAreas";
import type { CellValue } from "agentcalc/internal/types";
import { xlsxShownAs, type XlsxShownAs } from "../core/pivotBaseXlsx";

export type PivotItemValue = string | number | boolean;

export interface PlannedField {
  name: string;
  /** The field's distinct values: in the order a pivot draws them on an axis, in source order as a filter; empty otherwise. */
  items: PivotItemValue[];
}

export interface PivotDataPlan extends XlsxShownAs {
  field: number;
  subtotal: string;
}

export interface PivotPlan {
  sourceSheet: string;
  sourceRef: string;
  fields: PlannedField[];
  rows: number[];
  columns: number[];
  /** Each filter's field and the places of the items it keeps in that field's items; null keeps every one. */
  pages: { field: number; kept: number[] | null }[];
  data: PivotDataPlan[];
  location: string;
}

// A pivot here's functions as Excel's data field names them (ST_DataConsolidateFunction); MEDIAN has none.
const SUBTOTALS: Readonly<Record<string, string>> = {
  SUM: "sum",
  COUNTA: "count",
  COUNT: "countNums",
  AVERAGE: "average",
  MAX: "max",
  MIN: "min",
  PRODUCT: "product",
  "STDEV.S": "stdDev",
  "STDEV.P": "stdDevp",
  "VAR.S": "var",
  "VAR.P": "varp",
};

type Grid = readonly (readonly (CellValue | null)[])[];

interface Bounds {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

const isBlank = (value: CellValue | null | undefined): boolean => value === null || value === undefined || value === "";

/** `bounds` without blank rows and columns at its edges, as TRIMRANGE reads it; null when every cell is blank. */
function trimmed(grid: Grid, bounds: Bounds): Bounds | null {
  const rows = Array.from({ length: bounds.bottom - bounds.top + 1 }, (_, at) => bounds.top + at);
  const cols = Array.from({ length: bounds.right - bounds.left + 1 }, (_, at) => bounds.left + at);
  const filledRows = rows.filter((row) => cols.some((col) => !isBlank(grid[row]?.[col])));
  const filledCols = cols.filter((col) => rows.some((row) => !isBlank(grid[row]?.[col])));
  const [top, left] = [filledRows[0], filledCols[0]];
  const [bottom, right] = [filledRows.at(-1), filledCols.at(-1)];
  return top === undefined || left === undefined || bottom === undefined || right === undefined ? null : { top, bottom, left, right };
}

const itemOf = (value: CellValue | null | undefined): PivotItemValue | null =>
  typeof value === "string" || typeof value === "number" || typeof value === "boolean" ? (value === "" ? null : value) : null;

/** The distinct values of column `col` below the header, compared as GROUPBY keys are, in source order. */
function distinctItems(grid: Grid, bounds: Bounds, col: number): PivotItemValue[] {
  const seen = new Map<string, PivotItemValue>();
  Array.from({ length: bounds.bottom - bounds.top }, (_, at) => itemOf(grid[bounds.top + 1 + at]?.[col])).forEach((item) => {
    if (item !== null && !seen.has(cellIdentity(item))) seen.set(cellIdentity(item), item);
  });
  return [...seen.values()];
}

// Excel shows an axis field's items in their listed order, so they are listed as the pivot draws them; a filter's keep source order.
const drawnOrder = (items: PivotItemValue[]): PivotItemValue[] => items.sort((left, right) => compareForSort(left, right, 1));

/** The source's header names, as the pivot matches them: without case. */
const headerOf = (grid: Grid, bounds: Bounds): string[] =>
  Array.from({ length: bounds.right - bounds.left + 1 }, (_, at) => String(grid[bounds.top]?.[bounds.left + at] ?? ""));

const placeOf = (header: readonly string[], field: string): number => header.findIndex((name) => name.toUpperCase() === field.toUpperCase());

/** Whether Excel's pivot table can describe the pivot: every function has a data field function, no field is date grouped. */
const isDescribable = (pivot: PivotTable): boolean =>
  pivot.functions.every((name) => SUBTOTALS[name] !== undefined) && pivot.rowGroups === undefined && pivot.columnGroups === undefined;

/** The source's grid bounds, or null when it is no range. */
function sourceBounds(source: string): Bounds | null {
  const bounds = parseRangeBounds(source);
  if (bounds === null) return null;
  const [top, bottom] = [Math.min(bounds.startRow, bounds.endRow) - 1, Math.max(bounds.startRow, bounds.endRow) - 1];
  return { top, bottom, left: Math.min(bounds.startCol, bounds.endCol), right: Math.max(bounds.startCol, bounds.endCol) };
}

/** `bounds` cut to the rows `grid` holds and the columns its widest row among them reaches; null when nothing is left. */
function withinGrid(grid: Grid, bounds: Bounds): Bounds | null {
  const bottom = Math.min(bounds.bottom, grid.length - 1);
  const width = grid.slice(bounds.top, bottom + 1).reduce((widest, row) => Math.max(widest, row.length), 0);
  const right = Math.min(bounds.right, width - 1);
  return bottom < bounds.top || right < bounds.left ? null : { ...bounds, bottom, right };
}

const refOf = (bounds: Bounds): string => `${indexToColumn(bounds.left)}${bounds.top + 1}:${indexToColumn(bounds.right)}${bounds.bottom + 1}`;

/** The table the pivot drew under its filters: its spill below the filter rows and the blank row. */
function tableLocation(pivot: PivotTable, spills: readonly SpillArea[]): string | null {
  const spill = spills.find(({ anchor }) => anchor.row === pivot.anchor.row && anchor.col === pivot.anchor.col);
  if (spill === undefined) return null;
  const top = spill.area.top + (pivot.filters.length === 0 ? 0 : pivot.filters.length + 1);
  return top > spill.area.bottom ? null : refOf({ top, bottom: spill.area.bottom, left: spill.area.left, right: spill.area.right });
}

/** Each filter's kept items, by place among its field's items; null keeps every one. A filter none of whose items the
 *  source holds keeps none, which an Excel pivot table cannot say, so its plan is none. */
function pagesOf(pivot: PivotTable, header: readonly string[], fields: readonly PlannedField[]): PivotPlan["pages"] {
  return pivot.filters.map((filter) => {
    const field = placeOf(header, filter.field);
    const items = fields[field]?.items ?? [];
    const kept = filter.items.map((item) => items.findIndex((each) => cellIdentity(each) === cellIdentity(item))).filter((at) => at >= 0);
    return { field, kept: filter.items.length === 0 ? null : kept };
  });
}

/** Each value field with Excel's function and Show Values As for it; null when a base has no place in the fields written. */
function dataFieldsOf(pivot: PivotTable, header: readonly string[], fields: readonly PlannedField[]): PivotPlan["data"] | null {
  const lookup = { placeOf: (field: string) => placeOf(header, field), itemsOf: (place: number) => fields[place]?.items ?? [] };
  const data = pivot.values.map((name, at) => {
    const shown = xlsxShownAs(pivot.showAs?.[at] ?? null, pivot.bases?.[at] ?? null, lookup);
    return shown === null ? null : { field: placeOf(header, name), subtotal: SUBTOTALS[pivot.functions[at] ?? "SUM"] ?? "sum", ...shown };
  });
  return data.every((each) => each !== null) ? data.filter((each) => each !== null) : null;
}

/** The fields, each placed one with its items. */
function fieldsOf(grid: Grid, bounds: Bounds, header: readonly string[], placed: { axes: ReadonlySet<number>; pages: ReadonlySet<number> }): PlannedField[] {
  return header.map((name, at) => {
    const items = placed.axes.has(at) || placed.pages.has(at) ? distinctItems(grid, bounds, bounds.left + at) : [];
    return { name, items: placed.axes.has(at) ? drawnOrder(items) : items };
  });
}

/** `pivot` as an Excel pivot table over `grid` (its source sheet's values) on `sourceSheet`; null when it cannot be one. */
export function pivotPlan(pivot: PivotTable, sourceSheet: string, grid: Grid, spills: readonly SpillArea[]): PivotPlan | null {
  const whole = sourceBounds(pivot.source);
  const loaded = whole === null ? null : withinGrid(grid, whole);
  const bounds = loaded === null ? null : trimmed(grid, loaded);
  const location = tableLocation(pivot, spills);
  if (!isDescribable(pivot) || bounds === null || location === null) return null;
  const header = headerOf(grid, bounds);
  const places = (names: readonly string[]): number[] => names.map((name) => placeOf(header, name));
  const [rows, columns, pageFields] = [places(pivot.rows), places(pivot.columns), places(pivot.filters.map((filter) => filter.field))];
  if ([...rows, ...columns, ...pageFields, ...places(pivot.values)].some((at) => at < 0)) return null;
  const fields = fieldsOf(grid, bounds, header, { axes: new Set([...rows, ...columns]), pages: new Set(pageFields) });
  const pages = pagesOf(pivot, header, fields);
  const data = dataFieldsOf(pivot, header, fields);
  if (pages.some((page) => page.kept?.length === 0) || data === null) return null;
  return { sourceSheet, sourceRef: refOf(bounds), fields, rows, columns, pages, data, location };
}
