// The pasteValues edit: Excel's Paste Special > Values over a range in place, as Google Sheets' PASTE_VALUES.
// Each formula cell, and each cell a formula's answer spills into, gets the value it calculates to, keeping
// its style and the number format it shows in (a date stays a date). What the engine would not read back as
// that value is kept as a constant formula with no reference: an error as `=#N/A`, as an opened .xlsx keeps
// one, and text that would read as a number, date or formula as `="1,200"`. Pure.

import { writtenEntry } from "agentcalc/internal/writtenEntry";
import { isSpreadsheetErrorValue } from "agentcalc/internal/spreadsheet-errors";
import type { CellValue } from "agentcalc/internal/types";
import type { SpillArea } from "agentcalc/internal/spillAreas";
import { isRecord } from "agentcalc/internal/guards";
import { areaName } from "./explainText";
import type { CellBlock } from "./cellBlocks";
import type { SpreadsheetCellValue, StorableCell } from "./types";
import { isFormula, isFormulaOrSpilled, shownFormatAt, type ShownSheet } from "./shownCellFormat";

/** A sheet calculated for a paste. */
export type PasteSource = ShownSheet;

/** One cell the paste writes, 0-based. */
export interface PastedCell {
  row: number;
  col: number;
  cell: StorableCell;
}

/** Text as a formula that gives it back, its quotes doubled. */
const textConstant = (text: string): string => `="${text.replaceAll('"', '""')}"`;

/** The value a calculated `value` is pasted as in a cell of `format`: "" (a blank cell) for no answer, and `=""` for empty
 *  text, which ISBLANK and COUNTA tell from a blank as Excel's pasted "" is. */
export function pastedValue(value: CellValue | null | undefined, format: string | undefined, preferDDMMYYYY: boolean): SpreadsheetCellValue {
  if (isSpreadsheetErrorValue(value)) return `=${value.code}`;
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return Number.isFinite(value) ? value : "";
  if (typeof value !== "string") return "";
  if (value === "") return textConstant(value);
  const readsBack = !isFormula(value) && writtenEntry(value, format, preferDDMMYYYY) === null;
  return readsBack ? value : textConstant(value);
}

const inside = (area: CellBlock, inner: CellBlock): boolean =>
  area.top <= inner.top && inner.bottom <= area.bottom && area.left <= inner.left && inner.right <= area.right;

const overlaps = (a: CellBlock, b: CellBlock): boolean => a.top <= b.bottom && b.top <= a.bottom && a.left <= b.right && b.left <= a.right;

/** Why a paste over `area` is refused: it covers part of a spilled answer, which would block it; null when it may go ahead. */
export function pasteSpillProblem(spills: readonly SpillArea[], area: CellBlock): string | null {
  const cut = spills.find((spill) => overlaps(spill.area, area) && !inside(area, spill.area));
  if (cut === undefined) return null;
  return `the range covers part of the answer spilled over ${areaName({ sheet: "", ...cut.area }, "")}: paste the whole answer or none of it`;
}

/** The cell `row`, `col` becomes: its value, the format it shows in, and its own style. */
function pastedCellAt(source: PasteSource, row: number, col: number): PastedCell {
  const stored = source.stored[row]?.[col];
  const f = shownFormatAt(source, row, col);
  const v = pastedValue(source.values[row]?.[col], f, source.preferDDMMYYYY);
  const s = isRecord(stored) ? stored["s"] : undefined;
  return { row, col, cell: { v, ...(f === undefined ? {} : { f }), ...(s === undefined || s === null ? {} : { s }) } };
}

/** The rows and columns of `area` the sheet has anything in: its stored cells and its spills. */
function filledExtent(source: PasteSource, area: CellBlock): CellBlock {
  // Reduced, not spread: a sheet's million rows spread into Math.max overflow the call stack.
  const rows = source.spills.reduce((most, spill) => Math.max(most, spill.area.bottom + 1), source.stored.length);
  const storedCols = source.stored.reduce((most, cells) => Math.max(most, cells.length), 0);
  const cols = source.spills.reduce((most, spill) => Math.max(most, spill.area.right + 1), storedCols);
  return { ...area, bottom: Math.min(area.bottom, rows - 1), right: Math.min(area.right, cols - 1) };
}

/** Every cell of `area` the paste writes, in reading order. */
export function pastedCells(source: PasteSource, area: CellBlock): PastedCell[] {
  const { top, left, bottom, right } = filledExtent(source, area);
  const rows = Array.from({ length: Math.max(0, bottom - top + 1) }, (_, offset) => top + offset);
  const cols = Array.from({ length: Math.max(0, right - left + 1) }, (_, offset) => left + offset);
  return rows.flatMap((row) => cols.filter((col) => isFormulaOrSpilled(source, row, col)).map((col) => pastedCellAt(source, row, col)));
}
