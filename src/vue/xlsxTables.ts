/**
 * A workbook's tables as Excel table parts (`xl/tables/tableN.xml`): which tables Excel can hold, their header cells
 * written as the text of their column names (Excel keeps a table's headers as text), and each part's XML with its
 * columns, totals row and Excel's default table style. Pure.
 */

import * as XLSX from "xlsx";
import { escapeHtml } from "./htmlText";
import { indexToColumn } from "agentcalc/internal/parser";
import { lastColOf, lastRowOf, type Table } from "agentcalc/internal/tables";

/** A block of cells, rows and columns 0-based. */
export interface CellArea {
  top: number;
  left: number;
  bottom: number;
  right: number;
}

/** What a table on a sheet must not meet in Excel: merged blocks, spills (and multi-cell array formulas), data tables. */
export type TableObstacles = readonly CellArea[];

// Excel's limit on the characters of a table's name and of a column's name.
const EXCEL_MAX_TABLE_NAME = 255;
const EXCEL_MAX_COLUMN_NAME = 255;
const CONTROL_CHARACTER = /\p{Cc}/u;
// Excel reads `_x0041_` in a part's text as the character it codes (ST_Xstring), so a name holding one would come back changed.
const CODED_CHARACTER = /_x[0-9a-f]{4}_/iu;
// The style Excel gives a table it makes (Insert > Table).
const DEFAULT_TABLE_STYLE = "TableStyleMedium2";
const MAIN_NAMESPACE = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";

/** The cells `table` covers, its header and totals rows included. */
export const tableArea = (table: Table): CellArea => ({ top: table.headerRow, left: table.firstCol, bottom: lastRowOf(table), right: lastColOf(table) });

const meets = (one: CellArea, other: CellArea): boolean =>
  one.top <= other.bottom && other.top <= one.bottom && one.left <= other.right && other.left <= one.right;

/** Whether an Excel part holds `text` as written: it has no control character and no `_xHHHH_` code. */
export const isPartText = (text: string): boolean => !CONTROL_CHARACTER.test(text) && !CODED_CHARACTER.test(text);

const isWritableName = (name: string, limit: number): boolean => name.length <= limit && isPartText(name);

/** Whether Excel can hold `table` as a table part on a sheet with `obstacles`: it meets none, and its names are within Excel's limits. */
export function isWritableTable(table: Table, obstacles: TableObstacles): boolean {
  const area = tableArea(table);
  const named = isWritableName(table.name, EXCEL_MAX_TABLE_NAME) && table.columns.every((column) => isWritableName(column, EXCEL_MAX_COLUMN_NAME));
  return named && !obstacles.some((obstacle) => meets(area, obstacle));
}

/** `area` as an A1 range. */
const areaRef = ({ top, left, bottom, right }: CellArea): string => `${indexToColumn(left)}${top + 1}:${indexToColumn(right)}${bottom + 1}`;

/** `worksheet` with each table's header cells written as the text of its column names, and its range grown to hold the tables. */
export function withTableHeaders(worksheet: XLSX.WorkSheet, tables: readonly Table[]): XLSX.WorkSheet {
  if (tables.length === 0) return worksheet;
  const range = XLSX.utils.decode_range(worksheet["!ref"] ?? "A1");
  const headers = tables.flatMap((table) => {
    const area = tableArea(table);
    range.e = { r: Math.max(range.e.r, area.bottom), c: Math.max(range.e.c, area.right) };
    return table.columns.map((name, offset) => [XLSX.utils.encode_cell({ r: table.headerRow, c: table.firstCol + offset }), { t: "s", v: name }] as const);
  });
  return { ...worksheet, ...Object.fromEntries(headers), "!ref": XLSX.utils.encode_range(range) };
}

/** What a totals-row cell writes into its column: its formula, its text as a label, or nothing. */
export type TotalsCell = { formula: string } | { label: string } | null;

/** The totals cell of each column of `table`, read from the written `worksheet`. */
export function totalsCells(worksheet: XLSX.WorkSheet, table: Table): TotalsCell[] {
  const { totalsRow } = table;
  return table.columns.map((_, offset) => {
    const cell = totalsRow === null ? undefined : worksheet[XLSX.utils.encode_cell({ r: totalsRow, c: table.firstCol + offset })];
    if (typeof cell?.f === "string") return { formula: cell.f };
    return cell?.t === "s" && typeof cell.v === "string" && cell.v !== "" ? { label: cell.v } : null;
  });
}

/** One `<tableColumn>`: its totals cell as Excel writes it, a formula as `custom` with its `<totalsRowFormula>`. */
function tableColumnXml(name: string, id: number, totals: TotalsCell): string {
  const opening = `<tableColumn id="${id}" name="${escapeHtml(name)}"`;
  if (totals === null) return `${opening}/>`;
  if ("label" in totals) return `${opening} totalsRowLabel="${escapeHtml(totals.label)}"/>`;
  return `${opening} totalsRowFunction="custom"><totalsRowFormula>${escapeHtml(totals.formula)}</totalsRowFormula></tableColumn>`;
}

/** The table part of `table`, numbered `id` in the workbook, with its columns' totals cells. */
export function tablePartXml(table: Table, id: number, totals: readonly TotalsCell[]): string {
  const area = tableArea(table);
  const totalsRow = table.totalsRow === null ? 'totalsRowShown="0"' : 'totalsRowCount="1"';
  const name = escapeHtml(table.name);
  const columns = table.columns.map((column, index) => tableColumnXml(column, index + 1, totals[index] ?? null)).join("");
  return [
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n`,
    `<table xmlns="${MAIN_NAMESPACE}" id="${id}" name="${name}" displayName="${name}" ref="${areaRef(area)}" ${totalsRow}>`,
    `<autoFilter ref="${areaRef({ ...area, bottom: table.lastDataRow })}"/>`,
    `<tableColumns count="${table.columns.length}">${columns}</tableColumns>`,
    `<tableStyleInfo name="${DEFAULT_TABLE_STYLE}" showFirstColumn="0" showLastColumn="0" showRowStripes="1" showColumnStripes="0"/>`,
    `</table>`,
  ].join("");
}
