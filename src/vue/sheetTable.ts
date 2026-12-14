// SheetJS writes a number format into `data-z` unescaped (`">"0`, `" Total="0.00`), so no pattern can read such a tag back.
// Nothing reads a format from the drawn table: each formatted cell keeps the text the format gave it and goes without one.

import * as XLSX from "xlsx";
import { TABLE_ID } from "./sheetHeadings";

const isFormattedCell = (value: unknown): value is XLSX.CellObject => typeof value === "object" && value !== null && "t" in value && "z" in value;

// sheet_to_html shows a cell's cached text, else what formatting caches on it; an error cell caches none and shows "".
const shownText = (cell: XLSX.CellObject): string => {
  const probe = { ...cell };
  XLSX.utils.format_cell(probe);
  return probe.w ?? "";
};

const formatless = (cell: XLSX.CellObject): XLSX.CellObject => ({ ...cell, w: shownText(cell), z: undefined });

const withoutFormat = <Value>(value: Value): Value | XLSX.CellObject => (isFormattedCell(value) ? formatless(value) : value);

/** `worksheet` with every number format dropped, each cell showing the same text; a dense sheet's `!data` too. */
export const withoutNumberFormats = (worksheet: XLSX.WorkSheet): XLSX.WorkSheet => {
  const sparse = Object.fromEntries(Object.entries(worksheet).map(([key, value]: [string, unknown]) => [key, withoutFormat(value)]));
  const dense = worksheet["!data"];
  return dense === undefined ? sparse : { ...sparse, "!data": dense.map((row) => row?.map(withoutFormat)) };
};

/** The table the card draws from `worksheet`: SheetJS's, no cell carrying a `data-z`. */
export const sheetTableHtml = (worksheet: XLSX.WorkSheet): string =>
  XLSX.utils.sheet_to_html(withoutNumberFormats(worksheet), { id: TABLE_ID, editable: false });
