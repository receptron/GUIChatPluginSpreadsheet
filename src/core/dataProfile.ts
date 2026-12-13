// What each sheet of a calculated workbook holds, for an agent that cannot look at the grid: its used
// range, whether its first row is a header, and a profile of each column's data cells.

import { isDateFormat } from "agentcalc/internal/formatter";
import { writtenEntry } from "agentcalc/internal/writtenEntry";
import { indexToColumn } from "agentcalc/internal/parser";
import { cut } from "./explainText";
import { columnProfile, type ColumnProfile, type ProfiledCell } from "./columnProfile";
import { columnDirt } from "./columnDirt";
import { duplicateRowGroups } from "./duplicateRows";
import { totalRows, totalRowsProblem } from "./totalRows";
import { ERROR_SAMPLES } from "./listedFew";
import { calculatedAt, formulaIn, isBlankAt, storedValue, type Workbook } from "./workbookCells";
import { isBlankStored } from "./blankStored";
import type { ProfileRequest } from "./profileRequest";
import { requestedSheets } from "./sheetsRequest";

/** How many columns of a sheet are profiled; the rest are counted. */
export const PROFILE_COLUMNS = 20;

export interface UsedRange {
  top: number;
  left: number;
  bottom: number;
  right: number;
}

export interface ProfiledColumn {
  col: number;
  /** Its header's text, "" for a blank one, or null when the sheet has no header row. */
  header: string | null;
  profile: ColumnProfile;
  /** Its stray spaces, values written several ways, outliers, and numbers written as text. */
  dirt: string[];
}

export interface SheetProfile {
  name: string;
  /** Null for a sheet with nothing in it. */
  range: UsedRange | null;
  hasHeader: boolean;
  dataRows: number;
  columns: ProfiledColumn[];
  /** Columns of the range past PROFILE_COLUMNS, not profiled. */
  moreColumns: number;
  /** Header names repeated, ignoring case, data columns under a blank header, data rows holding the same values,
   *  typed total rows, and the dirt in the columns profiled. */
  problems: string[];
}

export interface DataProfile {
  sheets: SheetProfile[];
  /** Sheet names asked for that the workbook does not have. */
  unknownSheets: string[];
}

interface Place {
  workbook: Workbook;
  sheet: number;
}

const widest = (rows: readonly unknown[]): number => rows.reduce<number>((most, row) => Math.max(most, Array.isArray(row) ? row.length : 0), 0);

const gridSize = ({ workbook, sheet }: Place): { rows: number; cols: number } => {
  const stored = workbook.sheets[sheet]?.data ?? [];
  const calculated = workbook.calculated[sheet] ?? [];
  return { rows: Math.max(stored.length, calculated.length), cols: Math.max(widest(stored), widest(calculated)) };
};

const widened = (range: UsedRange | null, row: number, col: number): UsedRange =>
  range === null
    ? { top: row, left: col, bottom: row, right: col }
    : { top: range.top, left: Math.min(range.left, col), bottom: row, right: Math.max(range.right, col) };

const indicesBelow = (count: number): number[] => Array.from({ length: count }, (_, index) => index);

/** The smallest range holding every cell that is not blank, or null when every cell is. */
function usedRange(place: Place): UsedRange | null {
  const { rows, cols } = gridSize(place);
  return indicesBelow(rows).reduce<UsedRange | null>(
    (range, row) => indicesBelow(cols).reduce((within, col) => (isBlankAt(place.workbook, place.sheet, row, col) ? within : widened(within, row, col)), range),
    null,
  );
}

const storedAt = ({ workbook, sheet }: Place, row: number, col: number): unknown => workbook.sheets[sheet]?.data[row]?.[col];

/** Typed text: not a formula, and still text once calculated. */
const isTypedText = (place: Place, row: number, col: number): boolean =>
  formulaIn(storedAt(place, row, col)) === null && typeof calculatedAt(place.workbook, place.sheet, row, col) === "string";

const columnsOf = (range: UsedRange): number[] => Array.from({ length: range.right - range.left + 1 }, (_, index) => range.left + index);
const rowsBelow = (range: UsedRange, from: number): number[] => Array.from({ length: range.bottom - from + 1 }, (_, index) => from + index);

/** Whether the range's first row is a header: all typed text, over at least one cell that is not text. */
function hasHeaderRow(place: Place, range: UsedRange): boolean {
  if (range.bottom === range.top) return false;
  const filled = columnsOf(range).filter((col) => !isBlankAt(place.workbook, place.sheet, range.top, col));
  if (!filled.every((col) => isTypedText(place, range.top, col))) return false;
  const isNonText = (row: number, col: number): boolean =>
    !isBlankAt(place.workbook, place.sheet, row, col) && typeof calculatedAt(place.workbook, place.sheet, row, col) !== "string";
  return rowsBelow(range, range.top + 1).some((row) => columnsOf(range).some((col) => isNonText(row, col)));
}

const formatOf = (cell: unknown): unknown => (typeof cell === "object" && cell !== null && "f" in cell ? cell.f : undefined);

// calculatedWorkbook calculates with the engine's default, month-first date order.
const DAY_FIRST = false;

/** A number is a date when its format is a date format, or when it was typed as date text. */
const isDateCell = (stored: unknown, value: unknown): boolean => {
  if (typeof value !== "number") return false;
  const format = formatOf(stored);
  if (typeof format === "string" && isDateFormat(format)) return true;
  const text = storedValue(stored);
  return typeof text === "string" && formulaIn(stored) === null && writtenEntry(text, format, DAY_FIRST)?.kind === "date";
};

const profiledCell = (place: Place, row: number, col: number): ProfiledCell => {
  const stored = storedAt(place, row, col);
  const value = calculatedAt(place.workbook, place.sheet, row, col);
  const blank = isBlankAt(place.workbook, place.sheet, row, col);
  // A cell a table spills into holds nothing as written but a formula's value.
  const formula = formulaIn(stored) !== null || (isBlankStored(stored) && !blank);
  return { value, blank, formula, date: isDateCell(stored, value) };
};

const headerText = (place: Place, row: number, col: number): string => {
  const value = calculatedAt(place.workbook, place.sheet, row, col);
  return typeof value === "string" ? value : "";
};

function profiledColumn(place: Place, range: UsedRange, hasHeader: boolean, col: number): ProfiledColumn {
  const firstDataRow = hasHeader ? range.top + 1 : range.top;
  const rows = rowsBelow(range, firstDataRow);
  const cells = rows.map((row) => profiledCell(place, row, col));
  const dirt = columnDirt(
    col,
    cells.map((cell, index) => ({ row: rows[index] ?? 0, cell })),
  );
  return { col, header: hasHeader ? headerText(place, range.top, col) : null, profile: columnProfile(cells), dirt };
}

/** Header names given twice or more, ignoring case and surrounding spaces, each once as first written. */
export function repeatedHeaders(headers: string[]): string[] {
  const folded = headers.map((header) => header.trim().toLowerCase());
  const isFirstOfSeveral = (key: string, index: number): boolean => key !== "" && folded.indexOf(key) === index && folded.lastIndexOf(key) !== index;
  return headers.filter((_, index) => isFirstOfSeveral(folded[index] ?? "", index));
}

/** Lines for header names given twice or more, and for columns holding data under a blank header. */
function headerProblems(place: Place, range: UsedRange): string[] {
  const columns = columnsOf(range);
  const headers = columns.map((col) => headerText(place, range.top, col));
  const repeated = repeatedHeaders(headers).map((header) => `header "${cut(header)}" is given to more than one column`);
  const holdsData = (col: number): boolean => rowsBelow(range, range.top + 1).some((row) => !isBlankAt(place.workbook, place.sheet, row, col));
  const unnamed = columns
    .filter((col, index) => headers[index] === "" && holdsData(col))
    .map((col) => `column ${indexToColumn(col)} holds data under a blank header`);
  return [...repeated, ...unnamed];
}

/** "rows 7 and 8", "rows 3, 9 and 12", or the first few and how many more. */
function rowsText(rows: number[]): string {
  const named = rows.slice(0, ERROR_SAMPLES).map(String);
  if (rows.length > named.length) return `rows ${named.join(", ")} and ${rows.length - named.length} more`;
  return `rows ${named.slice(0, -1).join(", ")} and ${named.at(-1) ?? ""}`;
}

/** Lines for data rows holding the same values in every column of the range, compared as DROPDUPLICATES compares. */
function duplicateRowProblems(place: Place, range: UsedRange, firstDataRow: number): string[] {
  const rows = rowsBelow(range, firstDataRow);
  const valuesOf = (row: number): unknown[] | null => {
    const cols = columnsOf(range);
    if (cols.every((col) => isBlankAt(place.workbook, place.sheet, row, col))) return null;
    return cols.map((col) => calculatedAt(place.workbook, place.sheet, row, col));
  };
  return duplicateRowGroups(rows.map(valuesOf)).map((group) => `${rowsText(group.map((index) => (rows[index] ?? 0) + 1))} hold the same values`);
}

/** The line for typed total rows among the data rows, over the columns profiled. */
function totalRowProblems(place: Place, range: UsedRange, firstDataRow: number, cols: readonly number[]): string[] {
  const rows = rowsBelow(range, firstDataRow);
  const columns = cols.map((col) => ({ col, cells: rows.map((row) => profiledCell(place, row, col)) }));
  return totalRowsProblem(totalRows({ rows, columns }));
}

/** A column of a sheet's table: its header (null without a header row), its data rows and their cells. */
export interface TableColumn {
  col: number;
  header: string | null;
  rows: number[];
  cells: ProfiledCell[];
}

/** The table `profile` reads on a sheet: its used range's columns, row 1 as a header when it reads as one;
 *  null for a sheet with nothing in it. */
export function sheetTable(workbook: Workbook, sheet: number): { hasHeader: boolean; columns: TableColumn[] } | null {
  const place = { workbook, sheet };
  const range = usedRange(place);
  if (range === null) return null;
  const hasHeader = hasHeaderRow(place, range);
  const rows = rowsBelow(range, hasHeader ? range.top + 1 : range.top);
  const columns = columnsOf(range).map((col) => ({
    col,
    header: hasHeader ? headerText(place, range.top, col) : null,
    rows,
    cells: rows.map((row) => profiledCell(place, row, col)),
  }));
  return { hasHeader, columns };
}

function sheetProblems(place: Place, range: UsedRange, hasHeader: boolean, columns: readonly ProfiledColumn[]): string[] {
  const firstDataRow = hasHeader ? range.top + 1 : range.top;
  return [
    ...(hasHeader ? headerProblems(place, range) : []),
    ...duplicateRowProblems(place, range, firstDataRow),
    ...totalRowProblems(
      place,
      range,
      firstDataRow,
      columns.map((column) => column.col),
    ),
    ...columns.flatMap((column) => column.dirt),
  ];
}

const emptySheet = (name: string): SheetProfile => ({ name, range: null, hasHeader: false, dataRows: 0, columns: [], moreColumns: 0, problems: [] });

function sheetProfile(place: Place): SheetProfile {
  const name = place.workbook.sheets[place.sheet]?.name ?? "";
  const range = usedRange(place);
  if (range === null) return emptySheet(name);
  const hasHeader = hasHeaderRow(place, range);
  const all = columnsOf(range);
  const columns = all.slice(0, PROFILE_COLUMNS).map((col) => profiledColumn(place, range, hasHeader, col));
  return {
    name,
    range,
    hasHeader,
    dataRows: range.bottom - range.top + (hasHeader ? 0 : 1),
    columns,
    moreColumns: Math.max(0, all.length - PROFILE_COLUMNS),
    problems: sheetProblems(place, range, hasHeader, columns),
  };
}

/** The profile of each sheet asked for. */
export function dataProfile(workbook: Workbook, request: Exclude<ProfileRequest, null>): DataProfile {
  const { indices, unknownSheets } = requestedSheets(workbook, request);
  return { sheets: indices.map((sheet) => sheetProfile({ workbook, sheet })), unknownSheets };
}
