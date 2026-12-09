// A block of cells pasted from the clipboard's tab-separated text, the way Excel and Sheets put a copied
// range on it: one line per row, cells split by tabs, a cell holding a tab, line break or quote in quotes.
// Each field is read as a CSV field is (a number, TRUE/FALSE, a formula, else text). Pure.

import { csvFieldValue } from "../core/csvCells";
import { MAX_CSV_CELLS } from "../core/csvImport";
import { parseCsv } from "../core/csvParse";
import type { SpreadsheetCellValue, StorableCell } from "../core/types";
import { EXCEL_COLUMNS, EXCEL_ROWS } from "../engine/excelGrid";
import type { CellWrite } from "./cellBlocks";
import type { CellCoord } from "./sheetHeadings";

/** The most cells one paste writes, the limit a CSV loads under. */
export const MAX_PASTE_CELLS = MAX_CSV_CELLS;

const widthOf = (rows: readonly (readonly unknown[])[]): number => rows.reduce((widest, row) => Math.max(widest, row.length), 0);

/** The clipboard text as a rectangle of cell values, null for an empty field; a short or empty line is a row of the
 *  block all the same, its missing cells empty, as Excel pastes it. A lone line break is one empty cell: Excel's copy of a blank cell. */
export function pastedValues(text: string): (SpreadsheetCellValue | null)[][] {
  const rows = parseCsv(text, "\t").rows;
  const width = Math.max(widthOf(rows), Math.min(rows.length, 1));
  return rows.map((fields) => Array.from({ length: width }, (_, col) => csvFieldValue(fields[col] ?? "")));
}

/** How many cells the block covers: its rows by its widest row. */
export const blockCellCount = (rows: readonly (readonly unknown[])[]): number => rows.length * widthOf(rows);

/** The format and style of the cell a paste replaces, which a text paste keeps, as Excel keeps them. */
function keptLook(replaced: StorableCell | undefined): { f?: string; s?: unknown } {
  if (typeof replaced !== "object" || replaced === null) return {};
  return { ...(replaced.f !== undefined && { f: replaced.f }), ...(replaced.s !== undefined && { s: replaced.s }) };
}

/** What a pasted value leaves in the cell it replaces: the value with that cell's look; an empty field leaves the look alone. */
export function pastedCell(replaced: StorableCell | undefined, value: SpreadsheetCellValue | null): StorableCell {
  const look = keptLook(replaced);
  if (value !== null) return { v: value, ...look };
  return Object.keys(look).length === 0 ? null : look;
}

const onGrid = ({ row, col }: CellCoord): boolean => row >= 0 && col >= 0 && row < EXCEL_ROWS && col < EXCEL_COLUMNS;

/** The `count` rows a block pasted from `first` lands on: each shown row from it on, the rows a filter hides skipped. */
export function shownRowsFrom(first: number, count: number, hidden: ReadonlySet<number>): number[] {
  const rows: number[] = [];
  for (let row = first; rows.length < count; row += 1) if (!hidden.has(row)) rows.push(row);
  return rows;
}

/** The writes that paste `values` with its top-left cell at `at` over `data`, its rows on the shown rows only, as a copy
 *  of a filtered range leaves the hidden rows out; cells past the grid's edge are left out. */
export function pasteWrites(
  data: readonly (readonly StorableCell[])[],
  values: readonly (readonly (SpreadsheetCellValue | null)[])[],
  at: CellCoord,
  hidden: ReadonlySet<number> = new Set(),
): CellWrite[] {
  const rows = shownRowsFrom(at.row, values.length, hidden);
  return values.flatMap((fields, rowOffset) =>
    fields
      .map((value, colOffset) => ({ row: rows[rowOffset] ?? EXCEL_ROWS, col: at.col + colOffset, value }))
      .filter(onGrid)
      .map(({ row, col, value }) => ({ row, col, cell: pastedCell(data[row]?.[col], value) })),
  );
}
