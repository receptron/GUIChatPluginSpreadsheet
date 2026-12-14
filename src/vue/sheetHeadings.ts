// Column letters above the rendered table and row numbers beside it, and the cell addresses the
// View reads clicks and highlights by. SheetJS writes each cell's address into its id
// (`spreadsheet-table-B4`), so a cell is found by what it is rather than where it sits among the
// headings.

import { columnToIndex, indexToColumn } from "agentcalc/internal/parser";
import { CELL_OPENING, columnSpan, tagAttributes } from "./cellTags";

export const TABLE_ID = "spreadsheet-table";

export interface CellCoord {
  row: number;
  col: number;
}

const CELL_ID_PREFIX = `${TABLE_ID}-`;
const CELL_ADDRESS = /^([A-Z]+)([1-9]\d*)$/;
const TABLE = /(<table[^>]*>)([\s\S]*)<\/table>/;
const ROW = /<tr>([\s\S]*?)<\/tr>/g;
const CELL_ID = new RegExp(`id="${CELL_ID_PREFIX}([A-Z]+)([1-9]\\d*)"`, "g");

/** The id SheetJS gives the cell at `coord`. */
export const cellIdOf = ({ row, col }: CellCoord): string => `${CELL_ID_PREFIX}${indexToColumn(col)}${row + 1}`;

/** The id of the column letter above `col`. */
export const columnHeadingIdOf = (col: number): string => `${CELL_ID_PREFIX}col-${indexToColumn(col)}`;

/** The id of the row number beside `row`. */
export const rowHeadingIdOf = (row: number): string => `${CELL_ID_PREFIX}row-${row + 1}`;

/** The cell an id names, or null for anything that is not a cell's id (a heading, another element). */
export function cellAddressFromId(id: string): CellCoord | null {
  if (!id.startsWith(CELL_ID_PREFIX)) return null;
  const match = CELL_ADDRESS.exec(id.slice(CELL_ID_PREFIX.length));
  if (!match?.[1] || !match[2]) return null;
  return { row: Number(match[2]) - 1, col: columnToIndex(match[1]) };
}

const COLUMN_HEADING_ID = new RegExp(`^${CELL_ID_PREFIX}col-([A-Z]+)$`);

/** The column a column letter's id names, or null for any other id. */
export function columnFromHeadingId(id: string): number | null {
  const letters = COLUMN_HEADING_ID.exec(id)?.[1];
  return letters ? columnToIndex(letters) : null;
}

const ROW_HEADING_ID = new RegExp(`^${CELL_ID_PREFIX}row-([1-9]\\d*)$`);

/** The 0-based row a row number's id names, or null for any other id. */
export function rowFromHeadingId(id: string): number | null {
  const number = ROW_HEADING_ID.exec(id)?.[1];
  return number ? Number(number) - 1 : null;
}

/** The column index a heading control's attribute holds (a filter button's, a resize handle's), or null
 *  for anything that is not a whole number. */
export function columnIndexFromAttribute(attribute: string | null): number | null {
  if (attribute === null || !/^\d+$/.test(attribute)) return null;
  return Number(attribute);
}

/** The cells a row's markup holds, in order, read from their ids. */
const cellsOf = (rowHtml: string): CellCoord[] =>
  [...rowHtml.matchAll(CELL_ID)].flatMap((match) => (match[1] && match[2] ? [{ row: Number(match[2]) - 1, col: columnToIndex(match[1]) }] : []));

/** The columns a row's cells stand in, a merged cell's `colspan` counted: every column of the table, read from its first row. */
const spannedColumns = (rowHtml: string): number[] =>
  [...rowHtml.matchAll(CELL_OPENING)].flatMap(([, attributes = ""]) => {
    const read = tagAttributes(attributes);
    const cell = cellAddressFromId(read.get("id") ?? "");
    return cell === null ? [] : Array.from({ length: columnSpan(read) }, (_, offset) => cell.col + offset);
  });

const columnHeadings = (columns: number[]): string =>
  columns.map((col) => `<th scope="col" id="${columnHeadingIdOf(col)}">${indexToColumn(col)}</th>`).join("");

const numberedRow = (rowHtml: string, position: number): string => {
  const row = cellsOf(rowHtml)[0]?.row ?? position;
  return `<tr><th scope="row" id="${rowHeadingIdOf(row)}">${row + 1}</th>${rowHtml}</tr>`;
};

/** `html`, a table SheetJS rendered, with a row of column letters above it and a row number at the
 *  start of every row. Anything that is not such a table, or a table with no rows, is returned as it is. */
export function withHeadings(html: string): string {
  const table = TABLE.exec(html);
  if (!table?.[1] || table[2] === undefined) return html;
  const rows = [...table[2].matchAll(ROW)].map((match) => match[1] ?? "");
  const firstRow = rows[0];
  if (firstRow === undefined) return html;
  const head = `<thead><tr><th class="ss-corner"></th>${columnHeadings(spannedColumns(firstRow))}</tr></thead>`;
  return `${table[1]}${head}<tbody>${rows.map(numberedRow).join("")}</tbody></table>`;
}
