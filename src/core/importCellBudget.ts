// How much of a sheet an opened CSV or workbook loads. Measured on the tool path and in the View: a sheet's cost
// follows its rows more than its cells, and the View's table stops rendering long before Excel's last row, so rows
// are bounded apart from cells.

/** The most cells and rows a sheet takes from an opened CSV or workbook; rows past either are left out. */
export interface ImportLimits {
  cells: number;
  rows: number;
}

export const MAX_IMPORTED_CELLS = 1_000_000;
export const MAX_IMPORTED_ROWS = 250_000;
export const IMPORT_LIMITS: ImportLimits = { cells: MAX_IMPORTED_CELLS, rows: MAX_IMPORTED_ROWS };

/** How many leading rows a sheet keeps, given how many fit in its cell limit. */
export const keptRowCount = (rowsWithinCells: number, { rows }: ImportLimits = IMPORT_LIMITS): number => Math.min(rowsWithinCells, rows);

/** The limits as the reply and the tool's description state them. */
export const importLimitsText = ({ cells, rows }: ImportLimits = IMPORT_LIMITS): string =>
  `${cells.toLocaleString("en-US")} cells and ${rows.toLocaleString("en-US")} rows`;
