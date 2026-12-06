/**
 * A calculated sheet as the cells of an Excel worksheet: each value with its type (number, text,
 * TRUE/FALSE, error), the number format it shows in, and a formula Excel reads as this engine does,
 * kept with its answer. Pure: the download hands over the sheet as written and as calculated.
 */

import { indexToColumn } from "../engine/parser";
import { dateFormat, impliedFormatOf } from "../engine/impliedFormat";
import { isSpreadsheetErrorValue } from "../engine/spreadsheet-errors";
import type { SpillArea } from "../engine/spillAreas";
import type { CellValue } from "../engine/types";
import { isRecord } from "../engine/guards";
import { excelStoredFormula } from "./xlsxFormula";

/** One worksheet cell, in the shape SheetJS writes: `D` marks a dynamic-array formula over `F`. */
export interface XlsxCell {
  t: "n" | "s" | "b" | "e";
  v: number | string | boolean;
  f?: string;
  F?: string;
  D?: boolean;
  z?: string;
}

/** A sheet to write: as stored, calculated without display formatting, and as the card shows it. */
export interface SheetForExport {
  stored: readonly (readonly unknown[])[];
  values: readonly (readonly CellValue[])[];
  shown: readonly (readonly unknown[])[];
  spills: readonly SpillArea[];
  preferDDMMYYYY: boolean;
}

// The error codes an .xlsx stores (MS-XLS BErr); other errors (#SPILL!, #CALC!, Sheets' #ERROR!)
// are written as their text.
const ERROR_CODES: Readonly<Record<string, number>> = { "#NULL!": 0, "#DIV/0!": 7, "#VALUE!": 15, "#REF!": 23, "#NAME?": 29, "#NUM!": 36, "#N/A": 42 };
// The most characters an Excel cell holds; SheetJS refuses to write more.
const EXCEL_TEXT_LIMIT = 32767;

/** A cell as written: its formula (null for none) and its number format ("" for none). */
function writtenOf(stored: unknown): { formula: string | null; format: string } {
  const source = isRecord(stored) ? stored["v"] : stored;
  const format = isRecord(stored) && typeof stored["f"] === "string" ? stored["f"] : "";
  const formula = typeof source === "string" && source.startsWith("=") ? source : null;
  return { formula, format };
}

const ENDS_IN_HIGH_SURROGATE = /[\uD800-\uDBFF]$/;

/** `text` cut to Excel's limit, which counts UTF-16 units, without splitting a character in two. */
const withinTextLimit = (text: string): string => text.slice(0, EXCEL_TEXT_LIMIT).replace(ENDS_IN_HIGH_SURROGATE, "");

/** A calculated value as a typed cell, or null for a blank. */
export function typedValue(value: CellValue | undefined): XlsxCell | null {
  if (isSpreadsheetErrorValue(value)) {
    const code = ERROR_CODES[value.code];
    return code === undefined ? { t: "s", v: value.code } : { t: "e", v: code };
  }
  if (typeof value === "number") return Number.isFinite(value) ? { t: "n", v: value } : null;
  if (typeof value === "boolean") return { t: "b", v: value };
  if (typeof value === "string" && value !== "") return { t: "s", v: withinTextLimit(value) };
  return null;
}

// The first serial on which this engine's calendar and Excel's agree (1900-03-01): Excel counts a
// 1900-02-29 that never was, so each earlier date is one serial lower in Excel.
const FIRST_SHARED_SERIAL = 61;

/** `serial`, a date on this engine's calendar, as Excel numbers the same date. */
export const excelDateSerial = (serial: number): number => (serial < FIRST_SHARED_SERIAL ? serial - 1 : serial);

/** Whether a cell holds text the engine read as a date: it stores text and calculated to a number. */
function holdsDateText(stored: unknown, value: CellValue | undefined): value is number {
  const source = isRecord(stored) ? stored["v"] : stored;
  return typeof value === "number" && typeof source === "string" && !source.startsWith("=");
}

/** The format for a date written as text (`"2025-01-03"`), which the engine holds as its serial. */
function writtenDateFormat(serial: number): string {
  if (Number.isInteger(serial)) return "yyyy-mm-dd";
  return serial < 1 ? "h:mm:ss" : "yyyy-mm-dd h:mm:ss";
}

interface FormatSource {
  stored: unknown;
  value: CellValue | undefined;
  shown: unknown;
  /** The formula that decides the cell's shown format: its own, or its table's anchor's. */
  formula: string | null;
  /** Its table's anchor's format, which a spilled cell without one of its own shows in ("" for none). */
  anchorFormat?: string;
  preferDDMMYYYY: boolean;
}

/** The number format a number cell shows in, as the card decides it, or undefined for General. */
export function numberFormatOf({ stored, value, shown, formula, anchorFormat = "", preferDDMMYYYY }: FormatSource): string | undefined {
  if (typeof value !== "number") return undefined;
  const format = writtenOf(stored).format || anchorFormat;
  if (format !== "") return format;
  if (typeof shown !== "string") return undefined;
  if (formula === null) return writtenDateFormat(value);
  return impliedFormatOf(formula.replace(/^=/, ""), preferDDMMYYYY) ?? dateFormat(preferDDMMYYYY);
}

/** A1 address of a cell, zero-based. */
const addressOf = (row: number, col: number): string => `${indexToColumn(col)}${row + 1}`;

/** `area` as an A1 range (`A1:C4`). */
const rangeOf = (area: SpillArea["area"]): string => `${addressOf(area.top, area.left)}:${addressOf(area.bottom, area.right)}`;

/** Each cell a table covers, its anchor included, by `row,col`, with that table. */
export function spillIndex(spills: readonly SpillArea[]): ReadonlyMap<string, SpillArea> {
  const index = new Map<string, SpillArea>();
  spills.forEach((spill) => {
    const { top, left, bottom, right } = spill.area;
    Array.from({ length: bottom - top + 1 }, (_, dr) => Array.from({ length: right - left + 1 }, (__, dc) => index.set(`${top + dr},${left + dc}`, spill)));
  });
  return index;
}

/** The formula a cell holds, as Excel stores it, with the range it answers into. */
function storedFormulaAt(formula: string | null, table: SpillArea | undefined, row: number, col: number): { f: string; F: string } | null {
  const f = formula === null ? null : excelStoredFormula(formula);
  if (f === null) return null;
  const anchors = table !== undefined && table.anchor.row === row && table.anchor.col === col;
  return { f, F: anchors ? rangeOf(table.area) : addressOf(row, col) };
}

/** One cell of `sheet` at `row`, `col`, or null for a blank. `tables` is `spillIndex(sheet.spills)`. */
export function xlsxCellAt(sheet: SheetForExport, tables: ReadonlyMap<string, SpillArea>, row: number, col: number): XlsxCell | null {
  const stored = sheet.stored[row]?.[col];
  const value = sheet.values[row]?.[col];
  const { formula } = writtenOf(stored);
  const table = tables.get(`${row},${col}`);
  const anchor = table === undefined ? { formula: null, format: "" } : writtenOf(sheet.stored[table.anchor.row]?.[table.anchor.col]);
  const shown = sheet.shown[row]?.[col];
  const z = numberFormatOf({ stored, value, shown, formula: formula ?? anchor.formula, anchorFormat: anchor.format, preferDDMMYYYY: sheet.preferDDMMYYYY });
  const typed = typedValue(holdsDateText(stored, value) ? excelDateSerial(value) : value);
  const withFormat = (cell: XlsxCell): XlsxCell => (z === undefined ? cell : { ...cell, z });
  const kept = storedFormulaAt(formula, table, row, col);
  if (kept === null) return typed === null ? null : withFormat(typed);
  return withFormat({ ...(typed ?? { t: "s", v: "" }), ...kept, D: true });
}

/** Every non-blank cell of `sheet` by its A1 address, and the range they and the spills of their formulas span (null for none). */
export function xlsxCells(sheet: SheetForExport): { cells: Record<string, XlsxCell>; range: string | null } {
  const rows = Math.max(sheet.stored.length, sheet.values.length);
  const width = (row: number): number => Math.max(sheet.stored[row]?.length ?? 0, sheet.values[row]?.length ?? 0);
  const tables = spillIndex(sheet.spills);
  const entries = Array.from({ length: rows }, (_, row) =>
    Array.from({ length: width(row) }, (__, col) => ({ row, col, cell: xlsxCellAt(sheet, tables, row, col) })),
  ).flat();
  const filled = entries.filter((entry): entry is { row: number; col: number; cell: XlsxCell } => entry.cell !== null);
  if (filled.length === 0) return { cells: {}, range: null };
  const kept = filled.filter(({ cell }) => cell.F !== undefined).map(({ row, col }) => tables.get(`${row},${col}`)?.area);
  const areas = kept.filter((area): area is SpillArea["area"] => area !== undefined);
  const bottom = Math.max(...filled.map(({ row }) => row), ...areas.map((area) => area.bottom));
  const right = Math.max(...filled.map(({ col }) => col), ...areas.map((area) => area.right));
  const cells = Object.fromEntries(filled.map(({ row, col, cell }) => [addressOf(row, col), cell]));
  return { cells, range: rangeOf({ top: 0, left: 0, bottom, right }) };
}
