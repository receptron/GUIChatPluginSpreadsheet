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
import { MAX_TEXT_LENGTH } from "../engine/textLengthCap";
import { excelStoredFormula } from "./xlsxFormula";
import type { LambdaArities } from "./excelFormulaAllowlist";
import { writtenEntry } from "../engine/writtenEntry";
import { writtenArrayRanges } from "./xlsxArrayFormulas";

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
  values: readonly (readonly (CellValue | null)[])[];
  shown: readonly (readonly unknown[])[];
  spills: readonly SpillArea[];
  preferDDMMYYYY: boolean;
  /** The sheet's array formulas (Ctrl+Shift+Enter), each an A1 range (arrayFormulaRanges.ts). */
  arrayFormulas?: readonly string[];
  /** Formulas kept with their structured references, by `row,col`, for a file that carries their tables (xlsxTableFormulas.ts). */
  tableFormulas?: ReadonlyMap<string, string>;
  /** The upper-case spellings of the defined names the file writes that this sheet's formulas see (xlsxNames.ts). */
  definedNames?: ReadonlySet<string>;
  /** Those of `definedNames` that are LAMBDAs, which the sheet's formulas may only call. */
  lambdaArities?: LambdaArities;
}

/** Where a sheet's formulas answer: each table by the cells it covers, and each array formula's range by its top-left cell; and the defined names they may keep. */
interface AnswerAreas {
  tables: ReadonlyMap<string, SpillArea>;
  arrays: ReadonlyMap<string, string>;
  /** Formulas written with their structured references, by `row,col`. */
  kept: ReadonlyMap<string, string>;
  definedNames?: ReadonlySet<string>;
  lambdaArities?: LambdaArities;
}

// The error codes an .xlsx stores (MS-XLS BErr); other errors (#SPILL!, #CALC!, Sheets' #ERROR!)
// are written as their text.
const ERROR_CODES: Readonly<Record<string, number>> = { "#NULL!": 0, "#DIV/0!": 7, "#VALUE!": 15, "#REF!": 23, "#NAME?": 29, "#NUM!": 36, "#N/A": 42 };

/** A cell as written: its formula (null for none) and its number format ("" for none). */
function writtenOf(stored: unknown): { formula: string | null; format: string } {
  const source = isRecord(stored) ? stored["v"] : stored;
  const format = isRecord(stored) && typeof stored["f"] === "string" ? stored["f"] : "";
  const formula = typeof source === "string" && source.startsWith("=") ? source : null;
  return { formula, format };
}

const ENDS_IN_HIGH_SURROGATE = /[\uD800-\uDBFF]$/;

/** `text` cut to Excel's limit (SheetJS refuses to write more), without splitting a character in two. */
const withinTextLimit = (text: string): string => text.slice(0, MAX_TEXT_LENGTH).replace(ENDS_IN_HIGH_SURROGATE, "");

/** A calculated value as a typed cell, or null for a blank. */
export function typedValue(value: CellValue | null | undefined): XlsxCell | null {
  if (isSpreadsheetErrorValue(value)) {
    const code = ERROR_CODES[value.code];
    return code === undefined ? { t: "s", v: value.code } : { t: "e", v: code };
  }
  if (typeof value === "number") return Number.isFinite(value) ? { t: "n", v: value } : null;
  if (typeof value === "boolean") return { t: "b", v: value };
  if (typeof value === "string" && value !== "") return { t: "s", v: withinTextLimit(value) };
  return null;
}

/** The format for a date written as text (`"2025-01-03"`), which the engine holds as its serial. */
function writtenDateFormat(serial: number): string {
  if (Number.isInteger(serial)) return "yyyy-mm-dd";
  return serial < 1 ? "h:mm:ss" : "yyyy-mm-dd h:mm:ss";
}

/** The format of a value written as text, as the engine read it before calculating: a date's, or the
 *  one that shows a number as written (`"1,200"`, `"25%"`; see writtenNumber.ts). */
function writtenTextFormat(stored: unknown, serial: number, preferDDMMYYYY: boolean): string | undefined {
  const source = isRecord(stored) ? stored["v"] : stored;
  const entry = typeof source === "string" ? writtenEntry(source, isRecord(stored) ? stored["f"] : undefined, preferDDMMYYYY) : null;
  return entry?.kind === "number" ? (entry.format ?? undefined) : writtenDateFormat(serial);
}

interface FormatSource {
  stored: unknown;
  value: CellValue | null | undefined;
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
  if (formula === null) return writtenTextFormat(stored, value, preferDDMMYYYY);
  return impliedFormatOf(formula.replace(/^=/, ""), preferDDMMYYYY) ?? dateFormat(preferDDMMYYYY);
}

/** A1 address of a cell, zero-based. */
const addressOf = (row: number, col: number): string => `${indexToColumn(col)}${row + 1}`;

/** `area` as an A1 range (`A1:C4`). */
const rangeOf = (area: SpillArea["area"]): string => `${addressOf(area.top, area.left)}:${addressOf(area.bottom, area.right)}`;

/** Each cell a table covers, its anchor included, by `row,col`, with that table. */
function spillIndex(spills: readonly SpillArea[]): ReadonlyMap<string, SpillArea> {
  const index = new Map<string, SpillArea>();
  spills.forEach((spill) => {
    const { top, left, bottom, right } = spill.area;
    Array.from({ length: bottom - top + 1 }, (_, dr) => Array.from({ length: right - left + 1 }, (__, dc) => index.set(`${top + dr},${left + dc}`, spill)));
  });
  return index;
}

/** The formula a cell holds, as Excel stores it, with the range it answers into: an array formula's (no `D`), or a dynamic one's.
 *  A formula kept with its structured references is written so only where its A1 form is written too. */
function storedFormulaAt(formula: string | null, areas: AnswerAreas, row: number, col: number): { f: string; F: string; D?: true } | null {
  const a1Form = formula === null ? null : excelStoredFormula(formula, { definedNames: areas.definedNames, lambdaArities: areas.lambdaArities });
  if (a1Form === null) return null;
  const f = areas.kept.get(`${row},${col}`) ?? a1Form;
  const arrayRange = areas.arrays.get(`${row},${col}`);
  if (arrayRange !== undefined) return { f, F: arrayRange };
  const table = areas.tables.get(`${row},${col}`);
  const anchors = table !== undefined && table.anchor.row === row && table.anchor.col === col;
  return { f, F: anchors ? rangeOf(table.area) : addressOf(row, col), D: true };
}

/** One cell of `sheet` at `row`, `col`, or null for a blank. */
function xlsxCellAt(sheet: SheetForExport, areas: AnswerAreas, row: number, col: number): XlsxCell | null {
  const stored = sheet.stored[row]?.[col];
  const value = sheet.values[row]?.[col];
  const { formula } = writtenOf(stored);
  const table = areas.tables.get(`${row},${col}`);
  const anchor = table === undefined ? { formula: null, format: "" } : writtenOf(sheet.stored[table.anchor.row]?.[table.anchor.col]);
  const shown = sheet.shown[row]?.[col];
  const z = numberFormatOf({ stored, value, shown, formula: formula ?? anchor.formula, anchorFormat: anchor.format, preferDDMMYYYY: sheet.preferDDMMYYYY });
  const typed = typedValue(value);
  const withFormat = (cell: XlsxCell): XlsxCell => (z === undefined ? cell : { ...cell, z });
  const kept = storedFormulaAt(formula, areas, row, col);
  if (kept === null) return typed === null ? null : withFormat(typed);
  return withFormat({ ...(typed ?? { t: "s", v: "" }), ...kept });
}

/** Every non-blank cell of `sheet` by its A1 address, and the range they and the spills of their formulas span (null for none). */
export function xlsxCells(sheet: SheetForExport): { cells: Record<string, XlsxCell>; range: string | null } {
  const rows = Math.max(sheet.stored.length, sheet.values.length);
  const width = (row: number): number => Math.max(sheet.stored[row]?.length ?? 0, sheet.values[row]?.length ?? 0);
  const tables = spillIndex(sheet.spills);
  const answerAreas = {
    tables,
    arrays: writtenArrayRanges(sheet.stored, sheet.arrayFormulas, sheet.spills),
    definedNames: sheet.definedNames,
    lambdaArities: sheet.lambdaArities,
    kept: sheet.tableFormulas ?? new Map<string, string>(),
  };
  const entries = Array.from({ length: rows }, (_, row) =>
    Array.from({ length: width(row) }, (__, col) => ({ row, col, cell: xlsxCellAt(sheet, answerAreas, row, col) })),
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
