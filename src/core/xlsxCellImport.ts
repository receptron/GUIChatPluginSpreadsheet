// One cell of an Excel worksheet, as SheetJS reads it, written as a cell here: its value with its type, its
// number format, and its formula in this engine's spelling. Pure.

import { parseDate } from "agentcalc/internal/date-parser";
import { parseNumericString } from "agentcalc/internal/numericCoercion";
import { SPREADSHEET_ERRORS } from "agentcalc/internal/spreadsheet-errors";
import { importedFormula, type FormulaBlocker, type TableReading } from "./xlsxFormulaImport";
import { withLegacyIntersections } from "./legacyIntersections";
import type { SpreadsheetCell } from "./types";

/** The parts of a SheetJS cell this reads: type, value, shown text, formula, array range and flag, format. */
export interface StoredXlsxCell {
  t: string;
  v?: unknown;
  w?: string;
  f?: string;
  F?: string;
  D?: boolean;
  z?: string | number;
}

/** A cell as imported, or null for a blank; `blocker` says why a formula was kept as its saved value. */
export interface ImportedCell {
  cell: SpreadsheetCell | null;
  blocker?: FormulaBlocker;
  names?: string[];
}

// The error codes an .xlsx stores (MS-XLS BErr), for a cell whose shown text SheetJS did not keep.
const ERROR_TEXTS: Readonly<Record<number, string>> = { 0: "#NULL!", 7: "#DIV/0!", 15: "#VALUE!", 23: "#REF!", 29: "#NAME?", 36: "#NUM!", 42: "#N/A" };
// An error this engine has no code for (`#GETTING_DATA`, `#FIELD!`) is its general error, not a lookup miss IFNA would catch.
const UNKNOWN_ERROR = "#ERROR!";
const GENERAL = /^general$/i;

const isEngineError = (text: string | undefined): text is string => SPREADSHEET_ERRORS.some((code) => code === text);

/** An error cell's code: its shown text when the engine has that error, else its stored number's. */
function errorText(cell: StoredXlsxCell): string {
  if (isEngineError(cell.w)) return cell.w;
  return (typeof cell.v === "number" ? ERROR_TEXTS[cell.v] : undefined) ?? UNKNOWN_ERROR;
}

/** Whether a cell holding `text` would read as something else here: a formula, a number, a date, or a blank. */
export function readsAsOtherThanText(text: string): boolean {
  if (text.startsWith("=") || text.trim() === "") return true;
  return parseNumericString(text) !== null || parseDate(text, false) !== null || parseDate(text, true) !== null;
}

/** Text as a cell's value that reads back as exactly that text: as it is, or as a formula answering it (`="007"`). */
export const textValue = (text: string): string => (readsAsOtherThanText(text) ? `="${text.replaceAll('"', '""')}"` : text);

/** The value a cell holds without its formula, or null for a blank. */
export function storedValue(cell: StoredXlsxCell): string | number | boolean | null {
  if (cell.t === "n" && typeof cell.v === "number" && Number.isFinite(cell.v)) return cell.v;
  if (cell.t === "b" && typeof cell.v === "boolean") return cell.v;
  if (cell.t === "s" && typeof cell.v === "string") return textValue(cell.v);
  if (cell.t === "e") return `=${errorText(cell)}`;
  return null;
}

/** The cell's number format, or undefined for General. */
const formatOf = (cell: StoredXlsxCell): string | undefined => (typeof cell.z === "string" && !GENERAL.test(cell.z) ? cell.z : undefined);

/** `value` as a cell with the stored cell's format. */
function withFormat(value: string | number | boolean, cell: StoredXlsxCell): SpreadsheetCell {
  const format = formatOf(cell);
  return format === undefined ? { v: value } : { v: value, f: format };
}

/** Whether `cell` holds a legacy formula: saved without the dynamic-array flag and not as an array formula
 *  (Ctrl+Shift+Enter), which evaluates as an array. */
const isLegacyFormula = (cell: StoredXlsxCell): boolean => cell.F === undefined && cell.D !== true;

/** A legacy formula with the `@`s Excel 365 shows for it. One keeping structured references is kept so when its
 *  A1 form takes none; otherwise its A1 form takes them, since where an `@` goes is found on that form. */
function legacyFormula(formula: string, resolved: string | undefined): string {
  if (resolved === undefined) return withLegacyIntersections(formula);
  const intersected = withLegacyIntersections(resolved);
  return intersected === resolved ? formula : intersected;
}

/** `cell` as imported. `definedNames` are the workbook's names, upper-cased; `reading` the kept tables and the cell's
 *  place. A legacy formula takes the `@`s Excel 365 shows for it, so it is evaluated with implicit intersection as
 *  Excel evaluates it. */
export function importedCell(cell: StoredXlsxCell, definedNames: ReadonlySet<string>, reading?: TableReading): ImportedCell {
  const value = storedValue(cell);
  const saved = value === null ? null : withFormat(value, cell);
  if (typeof cell.f !== "string" || cell.f === "") return { cell: saved };
  const read = importedFormula(cell.f, definedNames, reading);
  if (!("formula" in read)) return { cell: saved, blocker: read.blocker, names: read.names };
  return { cell: withFormat(isLegacyFormula(cell) ? legacyFormula(read.formula, read.resolved) : read.formula, cell) };
}
