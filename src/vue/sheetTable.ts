// SheetJS writes a number format into `data-z` unescaped (`">"0`, `" Total="0.00`), so no pattern can read such a tag back.
// Nothing reads a format from the drawn table: each formatted cell keeps the text the format gave it and goes without one.

import * as XLSX from "xlsx";
import { TABLE_ID } from "./sheetHeadings";

const isFormattedCell = (value: unknown): value is XLSX.CellObject => typeof value === "object" && value !== null && "t" in value && "z" in value;

const formatless = (cell: XLSX.CellObject): XLSX.CellObject => ({ ...cell, w: XLSX.utils.format_cell(cell), z: undefined });

/** `worksheet` with every number format dropped, each cell showing the same text. */
export const withoutNumberFormats = (worksheet: XLSX.WorkSheet): XLSX.WorkSheet =>
  Object.fromEntries(Object.entries(worksheet).map(([key, value]: [string, unknown]) => [key, isFormattedCell(value) ? formatless(value) : value]));

/** The table the card draws from `worksheet`: SheetJS's, no cell carrying a `data-z`. */
export const sheetTableHtml = (worksheet: XLSX.WorkSheet): string =>
  XLSX.utils.sheet_to_html(withoutNumberFormats(worksheet), { id: TABLE_ID, editable: false });
