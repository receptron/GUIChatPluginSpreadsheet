// A sheet's merged cells, as Excel's Merge & Center makes them: each block is one cell holding its
// top-left cell's value, and every other cell of it (a covered cell) is blank. A sheet lists its blocks
// as A1 ranges in `merges`. Pure.

import { shiftedSpan } from "agentcalc/internal/axisShift";
import { EXCEL_COLUMNS, EXCEL_ROWS } from "agentcalc/internal/excelGrid";
import { columnToIndex, indexToColumn } from "agentcalc/internal/parser";
import { isBlankStored } from "./blankStored";
import { cutJson } from "./cutText";
import { listedFew, sheetSentences } from "./listedFew";
import type { SheetAxisChange } from "agentcalc/internal/referenceShift";
import type { SpreadsheetSheet, StorableCell } from "./types";

/** A merged block: 0-based rows and columns, inclusive. */
export interface MergeBlock {
  top: number;
  left: number;
  bottom: number;
  right: number;
}

/** The blocks a sheet's `merges` makes, and a sentence for each entry that makes none. */
export interface ReadMerges {
  blocks: MergeBlock[];
  problems: string[];
}

const RANGE = /^([A-Za-z]{1,3})([1-9]\d*):([A-Za-z]{1,3})([1-9]\d*)$/;

/** A block written as Excel writes a range: `A1:C2`. */
export const blockText = ({ top, left, bottom, right }: MergeBlock): string => `${indexToColumn(left)}${top + 1}:${indexToColumn(right)}${bottom + 1}`;

const isOnGrid = (block: MergeBlock): boolean => block.bottom < EXCEL_ROWS && block.right < EXCEL_COLUMNS;

/** The block `written` makes, or why it makes none. */
function blockOf(written: unknown): MergeBlock | string {
  const [, firstLetters, firstDigits, lastLetters, lastDigits] = (typeof written === "string" ? RANGE.exec(written.trim()) : null) ?? [];
  if (firstLetters === undefined || firstDigits === undefined || lastLetters === undefined || lastDigits === undefined) return "is not a range such as A1:C1";
  const [firstRow, lastRow] = [Number(firstDigits) - 1, Number(lastDigits) - 1];
  const [firstCol, lastCol] = [columnToIndex(firstLetters.toUpperCase()), columnToIndex(lastLetters.toUpperCase())];
  const block = {
    top: Math.min(firstRow, lastRow),
    bottom: Math.max(firstRow, lastRow),
    left: Math.min(firstCol, lastCol),
    right: Math.max(firstCol, lastCol),
  };
  if (!isOnGrid(block)) return `is not on Excel's grid (rows 1 to ${EXCEL_ROWS}, columns A to ${indexToColumn(EXCEL_COLUMNS - 1)})`;
  return block.top === block.bottom && block.left === block.right ? "is one cell" : block;
}

const overlaps = (left: MergeBlock, right: MergeBlock): boolean =>
  left.top <= right.bottom && right.top <= left.bottom && left.left <= right.right && right.left <= left.right;

/** Adds `written` to `read`: its block, or the problem that leaves it out. */
function addMerge(read: ReadMerges, written: unknown): void {
  const block = blockOf(written);
  if (typeof block === "string") {
    read.problems.push(`${cutJson(written)} ${block}`);
    return;
  }
  const earlier = read.blocks.find((other) => overlaps(other, block));
  if (earlier === undefined) read.blocks.push(block);
  else read.problems.push(`${cutJson(written)} overlaps ${blockText(earlier)}`);
}

/** The blocks of `merges`, in order; an entry that is not a block, or overlaps an earlier one, is left out and said why. */
export function readMerges(merges: unknown): ReadMerges {
  if (merges === undefined) return { blocks: [], problems: [] };
  if (!Array.isArray(merges)) return { blocks: [], problems: ['merges is not a list of ranges such as ["A1:C1"]'] };
  const read: ReadMerges = { blocks: [], problems: [] };
  merges.forEach((written: unknown) => addMerge(read, written));
  return read;
}

/** Whether the cell at `row`, `col` is covered: in a block, and not its top-left cell. */
export const isCovered = (blocks: readonly MergeBlock[], row: number, col: number): boolean =>
  blocks.some((block) => row >= block.top && row <= block.bottom && col >= block.left && col <= block.right && (row !== block.top || col !== block.left));

/** Whether a block spans more than one row, so moving or hiding single rows would cut it. */
export const spansRows = (blocks: readonly MergeBlock[]): boolean => blocks.some((block) => block.bottom > block.top);

/** `block` after rows or columns are inserted or deleted, as Excel moves a merge: an insert inside it widens it,
 *  a delete through it narrows it; null when it is gone or left one cell. */
export function shiftedBlock(block: MergeBlock, change: SheetAxisChange): MergeBlock | null {
  const rows = change.axis === "row";
  const [low, high] = rows ? [block.top, block.bottom] : [block.left, block.right];
  const last = rows ? EXCEL_ROWS : EXCEL_COLUMNS;
  const span = shiftedSpan({ start: low + 1, end: high + 1 }, { kind: change.kind, at: change.at, count: change.count, last });
  if (span === null) return null;
  const moved = rows ? { ...block, top: span.start - 1, bottom: span.end - 1 } : { ...block, left: span.start - 1, right: span.end - 1 };
  return moved.top === moved.bottom && moved.left === moved.right ? null : moved;
}

/** A sheet's merges after rows or columns of it are inserted or deleted. */
export const withMergesShifted = (merges: unknown, change: SheetAxisChange): string[] =>
  readMerges(merges).blocks.flatMap((block) => {
    const moved = shiftedBlock(block, change);
    return moved === null ? [] : [blockText(moved)];
  });

/** A covered cell emptied: its value gone, its format and style kept. */
function emptied(cell: StorableCell): StorableCell {
  if (typeof cell !== "object" || cell === null) return null;
  const { f, s } = cell;
  return { ...(f === undefined ? {} : { f }), ...(s === undefined ? {} : { s }) };
}

/** A sheet with its merges applied, the A1 addresses of the covered cells whose values it dropped, and the merges it could not make. */
export interface MergedSheet {
  sheet: SpreadsheetSheet;
  dropped: string[];
  problems: string[];
}

/** `sheet` with only the merges it can make, written as A1 ranges, and every covered cell emptied, as Excel keeps only a block's top-left value. */
export function withMergesApplied(sheet: SpreadsheetSheet): MergedSheet {
  if (sheet.merges === undefined) return { sheet, dropped: [], problems: [] };
  const { blocks, problems } = readMerges(sheet.merges);
  const holdsCoveredValue = (cell: StorableCell, row: number, col: number): boolean => isCovered(blocks, row, col) && !isBlankStored(cell);
  const dropped = sheet.data.flatMap((cells, row) =>
    cells.flatMap((cell, col) => (holdsCoveredValue(cell, row, col) ? [`${indexToColumn(col)}${row + 1}`] : [])),
  );
  const data = sheet.data.map((cells, row) => cells.map((cell, col) => (holdsCoveredValue(cell, row, col) ? emptied(cell) : cell)));
  return { sheet: { ...sheet, data, merges: blocks.map(blockText) }, dropped, problems };
}

/** What applying merges did to one sheet, for the reply. */
export interface SheetMergeReport {
  sheet: string;
  dropped: string[];
  problems: string[];
}

/** The workbook with every sheet's merges applied, and what was refused or dropped on each sheet that had any. */
export function withWorkbookMerges(sheets: readonly SpreadsheetSheet[]): { sheets: SpreadsheetSheet[]; reports: SheetMergeReport[] } {
  const merged = sheets.map(withMergesApplied);
  const reports = merged.flatMap(({ sheet, dropped, problems }) => (dropped.length + problems.length === 0 ? [] : [{ sheet: sheet.name, dropped, problems }]));
  return { sheets: merged.map(({ sheet }) => sheet), reports };
}

/** The most covered cells the reply names on one sheet. */
const MAX_LISTED_CELLS = 10;

const listed = (cells: readonly string[]): string => listedFew(cells, ", ", MAX_LISTED_CELLS);

function reportText({ sheet, dropped, problems }: SheetMergeReport): string {
  const refused = problems.length === 0 ? "" : ` Sheet ${cutJson(sheet)}: these merges were not made: ${listedFew(problems, "; ")}.`;
  const droppedText =
    dropped.length === 0
      ? ""
      : ` Sheet ${cutJson(sheet)}: these covered cells' values were dropped, as a merged block keeps only its top-left cell's value: ${listed(dropped)}.`;
  return refused + droppedText;
}

/** The reply's sentences about merges, or "" when every merge was made and no covered cell held a value. */
export const mergedCellsNote = (reports: readonly SheetMergeReport[]): string =>
  sheetSentences(reports.map(reportText), (count) => ` Merges on ${count} more sheet(s) were refused or dropped values the same way.`);
