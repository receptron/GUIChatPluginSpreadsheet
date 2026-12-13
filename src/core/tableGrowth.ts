// A table's new rows, as Excel makes them: rows appended right below a table without a totals row, starting in its
// first column, join it, and every row a table gains gets each calculated column's formula where nothing else was
// written. A calculated column is one whose formula, read with its structured references resolved, fills more than
// half its other data rows. Pure: the edit applies what this returns.

import { parseRangeBounds } from "agentcalc/internal/formulaRefs";
import { indexToColumn } from "agentcalc/internal/parser";
import { withStructuredReferences } from "agentcalc/internal/structuredReferences";
import { arrayFormulaRanges } from "agentcalc/internal/arrayFormulaRanges";
import { isTableSpec, lastColOf, lastRowOf, tableSetOf, type Table } from "agentcalc/internal/tables";
import type { TableSpec } from "agentcalc/internal/types";
import { majorityKeyIndex } from "./calculatedColumns";
import { copiedFormula, patternKey, type GridCell } from "./formulaPattern";
import { formulaIn } from "./workbookCells";
import { isBlankStored } from "./blankStored";
import { cutText } from "./cutText";
import type { SpreadsheetSheet } from "./types";

/** A table column's formula and the cell it is written in. */
interface CalculatedColumn {
  col: number;
  name: string;
  formula: string;
  from: GridCell;
}

/** A formula to write into a blank cell of the sheet, and the cell it is copied from. */
interface TableFill extends GridCell {
  formula: string;
  from: GridCell;
}

/** What a sheet's tables gaining rows changes: its tables when a range grew, the formulas to fill in, and one phrase per change. */
export interface TableGrowth {
  tables: TableSpec[] | null;
  fills: TableFill[];
  changes: string[];
}

const NO_GROWTH: TableGrowth = { tables: null, fills: [], changes: [] };

/** The rows from `first` to `last`, both kept. */
const rowsBetween = (first: number, last: number): number[] => Array.from({ length: Math.max(0, last - first + 1) }, (_, index) => first + index);

/** `formula` at `cell` in R1C1 form with its structured references resolved, so `[@Price]` and `A2` in row 2 compare equal. */
function resolvedKey(formula: string, tables: ReadonlyMap<string, Table>, sheet: string, cell: GridCell): string {
  return patternKey(`=${withStructuredReferences(formula.slice(1), tables, { sheet, ...cell })}`, cell);
}

/** The column's formula over `rows`, or null when it is not a calculated column there. */
function calculatedColumn(
  sheet: SpreadsheetSheet,
  tables: ReadonlyMap<string, Table>,
  col: number,
  rows: readonly number[],
): Omit<CalculatedColumn, "name"> | null {
  const formulas = rows.map((row) => formulaIn(sheet.data[row]?.[col] ?? null));
  const keysBy = (key: (formula: string, cell: GridCell) => string): (string | null)[] =>
    formulas.map((formula, index) => (formula === null ? null : key(formula, { row: rows[index] ?? 0, col })));
  // As written first: a reference to a whole table column (`Other[Price]`) is the same in every row only before it is resolved.
  const index = majorityKeyIndex(keysBy(patternKey)) ?? majorityKeyIndex(keysBy((formula, cell) => resolvedKey(formula, tables, sheet.name, cell)));
  const formula = index === null ? null : formulas[index];
  return index === null || formula === null || formula === undefined ? null : { col, formula, from: { row: rows[index] ?? 0, col } };
}

/** The table's calculated columns, judged on its data rows other than `fresh`. */
function calculatedColumns(sheet: SpreadsheetSheet, tables: ReadonlyMap<string, Table>, table: Table, fresh: readonly number[]): CalculatedColumn[] {
  const judged = rowsBetween(table.firstDataRow, table.lastDataRow).filter((row) => !fresh.includes(row));
  return table.columns.flatMap((name, offset) => {
    const column = calculatedColumn(sheet, tables, table.firstCol + offset, judged);
    return column === null ? [] : [{ ...column, name }];
  });
}

/** Whether a cell of the sheet is part of one of its array formulas, which a fill must not split. */
function inArrayFormula(sheet: SpreadsheetSheet, cell: GridCell): boolean {
  return [...arrayFormulaRanges(sheet.arrayFormulas).values()].some(
    (range) => range.row <= cell.row && cell.row < range.row + range.rows && range.col <= cell.col && cell.col < range.col + range.columns,
  );
}

/** Consecutive rows of one column as Excel names them: `C4:C6, C9`. */
function cellRuns(cells: readonly GridCell[]): string {
  const runs = cells.reduce<{ top: number; bottom: number; col: number }[]>((built, { row, col }) => {
    const last = built.at(-1);
    if (last !== undefined && last.bottom + 1 === row) last.bottom = row;
    else built.push({ top: row, bottom: row, col });
    return built;
  }, []);
  return runs
    .map(({ top, bottom, col }) => (top === bottom ? `${indexToColumn(col)}${top + 1}` : `${indexToColumn(col)}${top + 1}:${indexToColumn(col)}${bottom + 1}`))
    .join(", ");
}

/** Each calculated column's formula for the blank cells of rows `fresh`, outside array formulas. */
function columnFills(sheet: SpreadsheetSheet, columns: readonly CalculatedColumn[], fresh: readonly number[]): { name: string; fills: TableFill[] }[] {
  return columns.flatMap(({ col, name, formula, from }) => {
    const cells = fresh.map((row) => ({ row, col })).filter((cell) => isBlankStored(sheet.data[cell.row]?.[col] ?? null) && !inArrayFormula(sheet, cell));
    return cells.length === 0
      ? []
      : [{ name, fills: cells.map(({ row, col: at }) => ({ row, col: at, formula: copiedFormula(formula, from, { row, col: at }), from })) }];
  });
}

/** A table's fills, and one phrase per column filled: `filled calculated column Amt of table Sales into C4:C6`. */
function tableFills(sheet: SpreadsheetSheet, columns: readonly CalculatedColumn[], fresh: readonly number[], table: string): Omit<TableGrowth, "tables"> {
  const filled = columnFills(sheet, columns, fresh);
  return {
    fills: filled.flatMap(({ fills }) => fills),
    changes: filled.map(({ name, fills }) => `filled calculated column ${cutText(name)} of table ${table} into ${cellRuns(fills)}`),
  };
}

/** The tables standing on sheet `index`, as the workbook reads them. */
function sheetTables(sheets: readonly SpreadsheetSheet[], index: number): { all: ReadonlyMap<string, Table>; own: Table[] } {
  const all = tableSetOf(sheets).tables;
  const name = sheets[index]?.name ?? "";
  return { all, own: [...all.values()].filter((table) => table.sheet === name) };
}

// The end row of a range's text: only its number changes, so `$` anchors and spelling stay as written.
const END_ROW = /\d+$/;

/** `table`'s range text written plainly, its last row `lastRow` (0-based). */
const plainRange = (table: Table, lastRow: number): string =>
  `${indexToColumn(table.firstCol)}${table.headerRow + 1}:${indexToColumn(lastColOf(table))}${lastRow + 1}`;

/** `spec`'s range text with its last row `lastRow`: as written but for the end row, or plainly when it is not written top to bottom. */
function grownRange(spec: TableSpec, table: Table, lastRow: number): string {
  const edited = spec.range.trim().replace(END_ROW, `${lastRow + 1}`);
  const bounds = parseRangeBounds(edited);
  return bounds?.startRow === table.headerRow + 1 && bounds.endRow === lastRow + 1 ? edited : plainRange(table, lastRow);
}

const isNamed = (spec: unknown, name: string): spec is TableSpec => isTableSpec(spec) && spec.name.toUpperCase() === name.toUpperCase();

const withRange = (spec: TableSpec, range: string): TableSpec => ({ ...spec, range });

/** Whether rows appended from sheet row `row` join `table`: right below it, from its first column, with no totals row below. */
const joinsTable = (table: Table, row: number, firstCol: number): boolean =>
  table.totalsRow === null && lastRowOf(table) + 1 === row && table.firstCol === firstCol;

/** What appending `height` rows from row `row`, column A, of sheet `index` changes: the table right above them grows to hold
 *  them and its calculated columns, read from its old rows, are filled in. */
export function appendGrowth(sheets: readonly SpreadsheetSheet[], index: number, row: number, height: number): TableGrowth {
  const sheet = sheets[index];
  const { all, own } = sheetTables(sheets, index);
  const joined = own.find((table) => joinsTable(table, row, 0));
  if (sheet === undefined || joined === undefined || height <= 0) return NO_GROWTH;
  const tables = (sheet.tables ?? []).map((spec) => (isNamed(spec, joined.name) ? withRange(spec, grownRange(spec, joined, row + height - 1)) : spec));
  const range = tables.find((spec) => isNamed(spec, joined.name))?.range ?? "";
  const { fills, changes } = tableFills(sheet, calculatedColumns(sheet, all, joined, []), rowsBetween(row, row + height - 1), joined.name);
  return { tables, fills, changes: [`table ${joined.name} grew to ${range}`, ...changes] };
}

/** What inserting `count` rows at row `at` (0-based) of sheet `index` changes, the references already moved: each table
 *  now holding inserted rows gets its calculated columns filled into them. */
export function rowInsertGrowth(sheets: readonly SpreadsheetSheet[], index: number, at: number, count: number): TableGrowth {
  const sheet = sheets[index];
  if (sheet === undefined) return NO_GROWTH;
  const { all, own } = sheetTables(sheets, index);
  const each = own.map((table) => {
    const fresh = rowsBetween(at, at + count - 1).filter((row) => table.firstDataRow <= row && row <= table.lastDataRow);
    return tableFills(sheet, fresh.length === 0 ? [] : calculatedColumns(sheet, all, table, fresh), fresh, table.name);
  });
  return { tables: null, fills: each.flatMap(({ fills }) => fills), changes: each.flatMap(({ changes }) => changes) };
}
