// A sheet's active filter written as Excel saves a filtered sheet: an <autoFilter> over the sheet's used
// range from row 1 (the header), a <filterColumn> listing the values each filtered column keeps, or its
// condition as a <customFilters>, and each row the filter hides marked hidden. Excel reopens the file with the same rows showing and the filter's
// buttons set. The sort is not written: Excel sorts by moving rows, and the View's sort is a view only.

import * as XLSX from "xlsx";
import { rowsHiddenByFilters } from "../core/filterViewRows";
import type { ConditionTest, ViewCondition } from "../core/filterCondition";
import type { ViewColumnFilter } from "../core/viewColumnFilter";
import { EXCEL_OPERATOR_NAMES } from "../core/xlsxCustomFilters";
import { filteredSpans } from "agentcalc/internal/filteredRows";
import { filteredWithHiddenIn } from "agentcalc/internal/filterRangeRows";
import type { RowSpan, SheetData } from "agentcalc/internal/types";
import { xmlText } from "./xmlAttributeText";

export interface SheetAutoFilter {
  /** The filtered range, header row included, e.g. `A1:D20`; null when only the hidden rows are written (filterBesideTables). */
  ref: string | null;
  filters: readonly ViewColumnFilter[];
  /** 0-based rows the filter hides. */
  hiddenRows: readonly number[];
}

/** The autoFilter of a sheet showing `texts` under `filters`, or null when nothing is filtered; `values` are the cells
 *  calculated without display formatting, which a condition reads. */
export function autoFilterOf(
  texts: readonly (readonly string[])[],
  filters: readonly ViewColumnFilter[],
  values: readonly (readonly unknown[])[],
): SheetAutoFilter | null {
  if (filters.length === 0) return null;
  const width = Math.max(1, ...texts.map((row) => row.length), ...filters.map(({ col }) => col + 1));
  const ref = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(0, texts.length - 1), c: width - 1 } });
  return { ref, filters, hiddenRows: [...rowsHiddenByFilters(texts, filters, values)].toSorted((a, b) => a - b) };
}

/** `worksheet` with the autoFilter's range and its hidden rows; SheetJS writes both. */
export function withAutoFilter(worksheet: XLSX.WorkSheet, filter: SheetAutoFilter): XLSX.WorkSheet {
  // Holes stay holes: SheetJS writes a `<row>` for every entry, and the layout's can reach the sheet's last row.
  const rows: XLSX.RowInfo[] = [];
  (worksheet["!rows"] ?? []).forEach((row, index) => {
    rows[index] = row;
  });
  filter.hiddenRows.forEach((row) => {
    rows[row] = { ...rows[row], hidden: true };
  });
  const range = filter.ref === null ? {} : { "!autofilter": { ref: filter.ref } };
  return { ...worksheet, ...range, "!rows": rows };
}

/** The 0-based rows `spans` cover. */
const rowsOf = (spans: readonly RowSpan[] | undefined): number[] =>
  (spans ?? []).flatMap(({ first, last }) => Array.from({ length: last - first + 1 }, (_, index) => first + index));

/** `sheet` under an AutoFilter over `ref` hiding `hiddenRows`: those rows filtered, and so each row the sheet hides by
 *  hand below the range's header, as Excel counts a hidden row inside a filtered range (engine/filterRangeRows.ts). */
function underAutoFilter(sheet: SheetData, hiddenRows: readonly number[], ref: string): SheetData {
  const { s, e } = XLSX.utils.decode_range(ref);
  const spans = filteredWithHiddenIn(filteredSpans(hiddenRows), sheet.hiddenRows, { first: s.r + 1, last: e.r });
  return spans.length === 0 ? sheet : { ...sheet, filteredRows: spans };
}

/** `engineSheets` with the rows each written filter hides as the file holds them, so the answers written are the ones
 *  Excel calculates on opening it: filtered under an AutoFilter, hidden by hand where the file keeps none (beside a table). */
export function sheetsAsWritten(engineSheets: readonly SheetData[], filters: readonly (SheetAutoFilter | null)[]): SheetData[] {
  return engineSheets.map((sheet, index) => {
    const filter = filters[index];
    if (!filter) return sheet;
    if (filter.ref !== null) return underAutoFilter(sheet, filter.hiddenRows, filter.ref);
    if (filter.hiddenRows.length === 0) return sheet;
    return { ...sheet, hiddenRows: filteredSpans([...rowsOf(sheet.hiddenRows), ...filter.hiddenRows]) };
  });
}

/** 0-based bounds of a block of cells, both ends included. */
interface CellBounds {
  top: number;
  left: number;
  bottom: number;
  right: number;
}

const meets = (a: CellBounds, b: CellBounds): boolean => a.top <= b.bottom && b.top <= a.bottom && a.left <= b.right && b.left <= a.right;

/** `filter` as a sheet holding tables over `areas` can write it. Excel lets no sheet AutoFilter meet a table (each table
 *  has its own), so one that does keeps only the rows it hides: the file opens showing what the card showed. */
export function filterBesideTables(filter: SheetAutoFilter | null, areas: readonly CellBounds[]): SheetAutoFilter | null {
  if (filter === null || filter.ref === null) return filter;
  const { s, e } = XLSX.utils.decode_range(filter.ref);
  const range = { top: s.r, left: s.c, bottom: e.r, right: e.c };
  return areas.some((area) => meets(range, area)) ? { ...filter, ref: null, filters: [] } : filter;
}

const customFilterXml = ({ operator, value }: ConditionTest): string => `<customFilter operator="${EXCEL_OPERATOR_NAMES[operator]}" val="${xmlText(value)}"/>`;

/** A condition as Excel's custom filter: the texts kept beside it have no place there, and show only as the rows left visible. */
function customFiltersXml({ first, second }: ViewCondition): string {
  const and = second?.join === "and" ? ' and="1"' : "";
  return `<customFilters${and}>${[first, ...(second === null ? [] : [second.test])].map(customFilterXml).join("")}</customFilters>`;
}

function filterColumnXml({ col, shown, condition }: ViewColumnFilter): string {
  if (condition !== undefined) return `<filterColumn colId="${col}">${customFiltersXml(condition)}</filterColumn>`;
  const blank = shown.includes("") ? ' blank="1"' : "";
  const values = shown.filter((text) => text !== "").map((text) => `<filter val="${xmlText(text)}"/>`);
  return `<filterColumn colId="${col}"><filters${blank}>${values.join("")}</filters></filterColumn>`;
}

const AUTO_FILTER = /<autoFilter ref="([^"]*)"\s*\/>/;

/** `sheetXml` with its <autoFilter> given a <filterColumn> per filter; unchanged without one. */
export function withFilterColumnsXml(sheetXml: string, filters: readonly ViewColumnFilter[]): string {
  if (filters.length === 0) return sheetXml;
  const columns = filters.toSorted((a, b) => a.col - b.col).map(filterColumnXml);
  return sheetXml.replace(AUTO_FILTER, (_, ref: string) => `<autoFilter ref="${ref}">${columns.join("")}</autoFilter>`);
}
