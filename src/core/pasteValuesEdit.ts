// The pasteValues edit: Excel's Paste Special > Values over a range in place, as Google Sheets' PASTE_VALUES.
// Each formula cell, and each cell a formula's answer spills into, gets the value it calculates to, keeping
// its style and the number format it shows in (a date stays a date). What the engine would not read back as
// that value is kept as a constant formula with no reference: an error as `=#N/A`, as an opened .xlsx keeps
// one, and text that would read as a number, date or formula as `="1,200"`. Pure.

import { writtenEntry } from "../engine/writtenEntry";
import { isSpreadsheetErrorValue } from "../engine/spreadsheet-errors";
import type { CellValue } from "../engine/types";
import type { SpillArea } from "../engine/spillAreas";
import { isRecord } from "../engine/guards";
import { numberFormatOf } from "../vue/xlsxCells";
import { areaName } from "./explainText";
import type { CellBlock } from "./cellBlocks";
import type { SpreadsheetCellValue, StorableCell } from "./types";

/** A sheet calculated for a paste: as stored, calculated without display formatting, as shown, and its spills. */
export interface PasteSource {
  stored: readonly (readonly unknown[])[];
  values: readonly (readonly (CellValue | null)[])[];
  shown: readonly (readonly unknown[])[];
  spills: readonly SpillArea[];
  preferDDMMYYYY: boolean;
}

/** One cell the paste writes, 0-based. */
export interface PastedCell {
  row: number;
  col: number;
  cell: StorableCell;
}

const isFormula = (value: unknown): value is string => typeof value === "string" && value.startsWith("=");

const storedValueOf = (stored: unknown): unknown => (isRecord(stored) ? stored["v"] : stored);

const formatOf = (stored: unknown): string | undefined => (isRecord(stored) && typeof stored["f"] === "string" ? stored["f"] : undefined);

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

/** The spill whose answer covers `row`, `col`, if any. */
const spillAt = (spills: readonly SpillArea[], row: number, col: number): SpillArea | undefined =>
  spills.find(({ area }) => area.top <= row && row <= area.bottom && area.left <= col && col <= area.right);

const inside = (area: CellBlock, inner: CellBlock): boolean =>
  area.top <= inner.top && inner.bottom <= area.bottom && area.left <= inner.left && inner.right <= area.right;

const overlaps = (a: CellBlock, b: CellBlock): boolean => a.top <= b.bottom && b.top <= a.bottom && a.left <= b.right && b.left <= a.right;

/** Why a paste over `area` is refused: it covers part of a spilled answer, which would block it; null when it may go ahead. */
export function pasteSpillProblem(spills: readonly SpillArea[], area: CellBlock): string | null {
  const cut = spills.find((spill) => overlaps(spill.area, area) && !inside(area, spill.area));
  if (cut === undefined) return null;
  return `the range covers part of the answer spilled over ${areaName({ sheet: "", ...cut.area }, "")}: paste the whole answer or none of it`;
}

/** The format `row`, `col` is shown in, written for its pasted value: the one its number shows in (its own, or the one its
 *  formula implies), else its own, so text or a logical keeps an `@` or any other format the cell had. */
function shownFormatAt(source: PasteSource, row: number, col: number): string | undefined {
  const stored = source.stored[row]?.[col];
  const spill = spillAt(source.spills, row, col);
  const anchor = spill === undefined ? undefined : source.stored[spill.anchor.row]?.[spill.anchor.col];
  const anchorFormula = storedValueOf(anchor);
  const formula = storedValueOf(stored);
  const shown = numberFormatOf({
    stored,
    value: source.values[row]?.[col],
    shown: source.shown[row]?.[col],
    formula: isFormula(formula) ? formula : isFormula(anchorFormula) ? anchorFormula : null,
    anchorFormat: formatOf(anchor) ?? "",
    preferDDMMYYYY: source.preferDDMMYYYY,
  });
  return shown ?? formatOf(stored);
}

/** The cell `row`, `col` becomes: its value, the format it shows in, and its own style. */
function pastedCellAt(source: PasteSource, row: number, col: number): PastedCell {
  const stored = source.stored[row]?.[col];
  const f = shownFormatAt(source, row, col);
  const v = pastedValue(source.values[row]?.[col], f, source.preferDDMMYYYY);
  const s = isRecord(stored) ? stored["s"] : undefined;
  return { row, col, cell: { v, ...(f === undefined ? {} : { f }), ...(s === undefined || s === null ? {} : { s }) } };
}

/** Whether the paste replaces `row`, `col`: a formula is written there, or an answer spills into it. */
const isPasted = (source: PasteSource, row: number, col: number): boolean =>
  isFormula(storedValueOf(source.stored[row]?.[col])) || spillAt(source.spills, row, col) !== undefined;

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
  return rows.flatMap((row) => cols.filter((col) => isPasted(source, row, col)).map((col) => pastedCellAt(source, row, col)));
}
