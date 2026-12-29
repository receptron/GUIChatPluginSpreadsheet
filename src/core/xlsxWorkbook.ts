// An Excel workbook as SheetJS reads it, turned into this plugin's sheets: each worksheet in order with its
// cells, and an account of what was cut, left out, or kept as a saved value. Pure: the parsed workbook in.

import { hiddenFieldOf } from "./sheetVisibility";
import { hiddenAxesOf } from "./xlsxHiddenAxes";
import { isRecord } from "agentcalc/internal/guards";
import { EXCEL_COLUMNS, EXCEL_ROWS } from "agentcalc/internal/excelGrid";
import { isDateFormat } from "agentcalc/internal/formatter";
import { parseSingleCellRef, type CellCoord } from "agentcalc/internal/formulaRefs";
import { importedCell, type ImportedCell, type StoredXlsxCell } from "./xlsxCellImport";
import { importedMerges } from "./xlsxMerges";
import type { FormulaBlocker, TablesKept } from "./xlsxFormulaImport";
import type { SpreadsheetCell, SpreadsheetSheet } from "./types";
import { calcPrIteration } from "./xlsxIteration";
import type { IterationSpec } from "agentcalc/internal/iterationSettings";
import { isRegisteredFunction } from "./functionList";
import { importedNames, type NameNotKept } from "./xlsxNameImport";
import type { DefinedNameSpec } from "agentcalc/internal/types";
import { keptRowCount, MAX_IMPORTED_CELLS } from "./importCellBudget";

// Days from 1900-01-00 to 1904-01-01: a serial in a 1904 workbook is this much smaller than in a 1900 one.
const DAYS_1904 = 1462;

/** The parts of a SheetJS workbook this reads. */
export interface StoredXlsxWorkbook {
  SheetNames: string[];
  Sheets: Record<string, Record<string, unknown>>;
  Workbook?: { Names?: unknown[]; WBProps?: { date1904?: boolean }; Sheets?: { Hidden?: number }[]; CalcPr?: unknown };
}

export interface ImportedSheetReport {
  name: string;
  /** Rows loaded, and rows the sheet has: fewer loaded when the cell limit cut it short. */
  rows: number;
  totalRows: number;
  columns: number;
  formulas: number;
  hidden: boolean;
}

export interface WorkbookImportReport {
  sheets: ImportedSheetReport[];
  /** Chart sheets and other sheets without cells, left out. */
  leftOut: string[];
  /** Formulas kept as the value Excel saved for them, by why. */
  keptAsValues: Record<FormulaBlocker, number>;
  /** The workbook's defined names not kept, with why, and those a formula kept as its saved value read. */
  definedNames: NameNotKept[];
  namesRead: string[];
  date1904: boolean;
}

export interface WorkbookImport {
  sheets: SpreadsheetSheet[];
  report: WorkbookImportReport;
}

interface PlacedCell extends CellCoord {
  imported: ImportedCell;
  /** Whether the cell keeps a formula, and the range it answers when it is an array formula (Ctrl+Shift+Enter). */
  formula: boolean;
  arrayRange: string | null;
}

interface ImportedSheet {
  sheet: SpreadsheetSheet;
  report: ImportedSheetReport;
  blocked: ImportedCell[];
}

/** What a sheet's cells are read with: the names it cannot read (upper-cased), its date system, its kept tables, and the sheet's name. */
interface SheetReading {
  definedNames: ReadonlySet<string>;
  date1904: boolean;
  kept: TablesKept;
  sheet: string;
}

const NO_TABLES: TablesKept = { tables: new Map(), refused: new Set() };

const isStoredCell = (value: unknown): value is StoredXlsxCell => isRecord(value) && typeof value["t"] === "string";

/** Whether `cell` is a part of an array formula's answer other than the cell holding the formula. */
const isSpilledPart = (cell: StoredXlsxCell): boolean => typeof cell.F === "string" && typeof cell.f !== "string";

/** The range of the array formula (Ctrl+Shift+Enter: no dynamic-array flag) `cell` holds, or null for none. */
const arrayRangeOf = (cell: StoredXlsxCell): string | null => (typeof cell.f === "string" && typeof cell.F === "string" && cell.D !== true ? cell.F : null);

/** `imported` with a date serial of a 1904 workbook moved to the 1900 calendar. */
function in1900Calendar(imported: ImportedCell): ImportedCell {
  const cell = imported.cell;
  if (cell === null || typeof cell.v !== "number" || cell.f === undefined || !isDateFormat(cell.f)) return imported;
  return { ...imported, cell: { ...cell, v: cell.v + DAYS_1904 } };
}

/** Whether `at` is on an Excel sheet; a malformed file can name a cell past its last row or column. */
const isOnGrid = (at: CellCoord | null): at is CellCoord => at !== null && at.row < EXCEL_ROWS && at.col < EXCEL_COLUMNS;

/** Each cell of `sheet` with its place, in no order; a cell off the grid is left out. */
function storedCells(sheet: Record<string, unknown>): (CellCoord & { cell: StoredXlsxCell })[] {
  return Object.entries(sheet).flatMap(([address, cell]) => {
    const at = address.startsWith("!") ? null : parseSingleCellRef(address);
    return !isOnGrid(at) || !isStoredCell(cell) ? [] : [{ ...at, cell }];
  });
}

/** Each cell of `sheet` that is not blank, with its place. The spilled parts of an array formula are left for the
 *  engine to spill into, unless the formula is kept as its saved value: then they keep theirs too. */
function placedCells(sheet: Record<string, unknown>, { definedNames, date1904, kept, sheet: name }: SheetReading): PlacedCell[] {
  const stored = storedCells(sheet);
  const read = ({ row, col, cell }: CellCoord & { cell: StoredXlsxCell }): ImportedCell =>
    importedCell(cell, definedNames, { ...kept, cell: { sheet: name, row, col } });
  const imported = stored.map((entry) => (isSpilledPart(entry.cell) ? null : read(entry)));
  const savedArrays = new Set(stored.flatMap(({ cell }, index) => (imported[index]?.blocker !== undefined && cell.F !== undefined ? [cell.F] : [])));
  return stored.flatMap(({ row, col, cell }, index) => {
    const own = imported[index] ?? (cell.F !== undefined && savedArrays.has(cell.F) ? read({ row, col, cell }) : null);
    if (own === null) return [];
    const formula = typeof cell.f === "string" && cell.f !== "" && own.blocker === undefined;
    return [{ row, col, imported: date1904 ? in1900Calendar(own) : own, formula, arrayRange: formula ? arrayRangeOf(cell) : null }];
  });
}

/** The largest of `numbers`, or 0 for none; without spreading, so a sheet of many rows cannot overflow the stack. */
const largest = (numbers: Iterable<number>): number => [...numbers].reduce((most, value) => Math.max(most, value), 0);

/** How many leading rows fit in `maxCells` cells, an empty row counting as one. */
export function rowsWithin(widths: readonly number[], maxCells: number): number {
  const cellsThrough = widths.reduce<number[]>((sums, width) => {
    sums.push((sums.at(-1) ?? 0) + Math.max(1, width));
    return sums;
  }, []);
  const firstOver = cellsThrough.findIndex((cells) => cells > maxCells);
  return firstOver < 0 ? widths.length : firstOver;
}

/** The rows of `placed` as a sheet's data, each as wide as its last cell, cut to the rows that fit. */
function sheetRows(placed: readonly PlacedCell[]): { data: (SpreadsheetCell | null)[][]; totalRows: number } {
  const byRow = new Map<number, Map<number, SpreadsheetCell>>();
  placed.forEach(({ row, col, imported }) => {
    if (imported.cell !== null) byRow.set(row, (byRow.get(row) ?? new Map()).set(col, imported.cell));
  });
  const totalRows = largest([...byRow.keys()].map((row) => row + 1));
  const widths = Array.from({ length: totalRows }, (_, row) => largest([...(byRow.get(row)?.keys() ?? [])].map((col) => col + 1)));
  const kept = keptRowCount(rowsWithin(widths, MAX_IMPORTED_CELLS));
  const data = Array.from({ length: kept }, (_, row) => Array.from({ length: widths[row] ?? 0 }, (__, col) => byRow.get(row)?.get(col) ?? null));
  return { data, totalRows };
}

/** One worksheet as a sheet (an empty one as one empty row) with its merged cells, with its line of the report and the formulas it kept as values. */
function importedSheet(sheet: Record<string, unknown>, hidden: boolean, reading: SheetReading): ImportedSheet {
  const name = reading.sheet;
  const placed = placedCells(sheet, reading);
  const { data, totalRows } = sheetRows(placed);
  const loaded = placed.filter(({ row }) => row < data.length);
  const report: ImportedSheetReport = {
    name,
    rows: data.length,
    totalRows,
    columns: largest(data.map((row) => row.length)),
    formulas: loaded.filter((cell) => cell.formula).length,
    hidden,
  };
  const blocked = loaded.flatMap(({ imported }) => (imported.blocker === undefined ? [] : [imported]));
  const merges = importedMerges(sheet["!merges"], data.length < totalRows ? data.length : EXCEL_ROWS);
  const arrayFormulas = loaded.flatMap(({ arrayRange }) => (arrayRange === null ? [] : [arrayRange]));
  const cells = { name, data: data.length === 0 ? [[]] : data, ...hiddenAxesOf(sheet) };
  const withArrays = arrayFormulas.length === 0 ? cells : { ...cells, arrayFormulas };
  return { sheet: merges.length === 0 ? withArrays : { ...withArrays, merges }, report, blocked };
}

/** How many formulas were kept as values for each reason, and the names they read. */
function blockedSummary(blocked: readonly ImportedCell[]): { keptAsValues: Record<FormulaBlocker, number>; namesRead: string[] } {
  const count = (blocker: FormulaBlocker): number => blocked.filter((cell) => cell.blocker === blocker).length;
  const byName = new Map(blocked.flatMap((cell) => cell.names ?? []).map((name) => [name.toUpperCase(), name]));
  const namesRead = [...byName.values()];
  return { keptAsValues: { external: count("external"), table: count("table"), name: count("name") }, namesRead };
}

/** `workbook` as sheets in its order, chart sheets left out, with the report of what changed on the way; a structured
 *  reference to one of `kept.tables` is kept, and a formula naming one of `kept.refused` keeps its saved value. */
/** The names of the sheets that open as worksheets: listed, with cells of their own, and not chart sheets. */
export const worksheetNames = (workbook: StoredXlsxWorkbook): string[] => workbook.SheetNames.filter((name) => isWorksheet(workbook.Sheets[name]));

export function workbookImport(workbook: StoredXlsxWorkbook, kept = NO_TABLES): WorkbookImport {
  const worksheets = worksheetNames(workbook);
  const names = importedNames(workbook.Workbook?.Names, { workbook: workbook.SheetNames, opened: worksheets }, isRegisteredFunction);
  const date1904 = workbook.Workbook?.WBProps?.date1904 === true;
  const imported = worksheets.map((name, index) => {
    const code = workbook.Workbook?.Sheets?.[workbook.SheetNames.indexOf(name)]?.Hidden;
    const reading = { definedNames: names.blocked[index] ?? new Set<string>(), date1904, kept: { ...kept, qualified: names.qualified }, sheet: name };
    return withVisibility(withNames(importedSheet(workbook.Sheets[name] ?? {}, Boolean(code), reading), names.names[index] ?? []), code);
  });
  const leftOut = workbook.SheetNames.filter((name) => !worksheets.includes(name));
  const summary = blockedSummary(imported.flatMap((entry) => entry.blocked));
  const report = { sheets: imported.map((entry) => entry.report), leftOut, definedNames: names.notKept, date1904, ...summary };
  return {
    sheets: withIteration(
      imported.map((entry) => entry.sheet),
      calcPrIteration(workbook.Workbook?.CalcPr),
    ),
    report,
  };
}

/** Whether `sheet` is a worksheet, not a chart sheet or another sheet without cells. */
const isWorksheet = (sheet: Record<string, unknown> | undefined): sheet is Record<string, unknown> =>
  sheet !== undefined && (sheet["!type"] === undefined || sheet["!type"] === "sheet");

/** `imported` with its sheet hidden as SheetJS's `Hidden` `code` says (sheetVisibility.ts). */
const withVisibility = (imported: ImportedSheet, code: unknown): ImportedSheet => ({ ...imported, sheet: { ...imported.sheet, ...hiddenFieldOf(code) } });

/** `imported` with the defined names its sheet holds, when it holds any. */
const withNames = (imported: ImportedSheet, names: DefinedNameSpec[]): ImportedSheet =>
  names.length === 0 ? imported : { ...imported, sheet: { ...imported.sheet, names } };

/** `sheets` with the workbook's iterative calculation on the first, where this workbook keeps it. */
const withIteration = (sheets: SpreadsheetSheet[], iteration: IterationSpec | null): SpreadsheetSheet[] =>
  iteration === null ? sheets : sheets.map((sheet, index) => (index === 0 ? { ...sheet, iterativeCalculation: iteration } : sheet));
