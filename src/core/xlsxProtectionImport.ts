// An opened file's sheet protection: each worksheet's `<sheetProtection>`, its unlocked cells from the cell formats
// in styles.xml, read back as the sheet's `protection`. SheetJS reads neither, so the package's markup is read.
// Pure: the parts come through `partText`.

import { EXCEL_COLUMNS, EXCEL_ROWS } from "agentcalc/internal/excelGrid";
import { parseSingleCellRef } from "agentcalc/internal/formulaRefs";
import { attributesOf, booleanText, isOn, partName, worksheetParts } from "./xlsxDataTableImport";
import { elementsOf } from "./xmlElements";
import { plainXmlMarkup } from "./xmlLexical";
import { lastWins, overlaid, unlockedRanges, type CellLocks, type Run, type Span } from "./xlsxUnlockedRanges";
import { PROTECTED_ACTIONS } from "./sheetProtection";
import type { SpreadsheetSheet } from "./types";

/** What reading protection back left out, by sheet name. */
export interface ProtectionImportReport {
  protectedSheets: string[];
  /** Sheets whose password was not kept. */
  passworded: string[];
  /** Options a sheet set that this workbook has no counterpart for. */
  optionsNotKept: { sheet: string; options: string[] }[];
  /** Sheets with more unlocked ranges than are kept. */
  cut: string[];
}

// Protect Sheet options a protected sheet here cannot allow, set when "0"; and limits it cannot keep, set when "1".
const ALLOWS_NOT_KEPT = ["formatCells", "formatColumns", "formatRows", "insertHyperlinks", "sort", "autoFilter"] as const;
const LIMITS_NOT_KEPT = ["selectLockedCells", "selectUnlockedCells"] as const;

const isOff = (value: string | undefined): boolean => ["0", "false"].includes(booleanText(value) ?? "");

/** The attributes of each `element` in `markup`. */
const tagsOf = (markup: string, element: string): Map<string, string>[] => elementsOf(markup, element).map(({ attributes }) => attributesOf(attributes));

/** Each format of one `<cellXfs>` or `<cellStyleXfs>` block, in order: its attributes and whether its own
 *  `<protection>` says unlocked. */
function formatsIn(stylesXml: string, block: string): { attributes: Map<string, string>; unlocked: boolean }[] {
  const inner = elementsOf(stylesXml, block)[0]?.content ?? "";
  return elementsOf(inner, "xf").map(({ attributes, content }) => ({
    attributes: attributesOf(attributes),
    unlocked: tagsOf(content, "protection").some((protection) => isOff(protection.get("locked"))),
  }));
}

/** The `cellXfs` formats of styles.xml, in order: whether each is unlocked. A format's own protection counts only
 *  with `applyProtection` on; otherwise its cell style's (`xfId` in `cellStyleXfs`) does, as the format says. */
export function unlockedFormats(stylesXml: string): boolean[] {
  const markup = plainXmlMarkup(stylesXml);
  const cellStyles = formatsIn(markup, "cellStyleXfs");
  return formatsIn(markup, "cellXfs").map(({ attributes, unlocked }) =>
    isOn(attributes.get("applyProtection")) ? unlocked : cellStyles[Number(attributes.get("xfId") ?? "0")]?.unlocked === true,
  );
}

/** The styles part the workbook's relationships name; Excel's own place when they name none. */
export function stylesPart(relationshipsXml: string): string {
  const styles = tagsOf(relationshipsXml, "Relationship").find((relationship) => (relationship.get("Type") ?? "").endsWith("/styles"));
  const target = styles?.get("Target");
  return target === undefined ? "xl/styles.xml" : partName(target);
}

/** A format index's lock: unlocked only when the index names an unlocked format. */
const unlockedBy = (formats: readonly boolean[], index: string | undefined): boolean => formats[Number(index ?? "0")] === true;

/** A cell as written in its row: its column (0-based), its format index, its attributes and its content. */
export interface WrittenCell {
  col: number;
  format: string | undefined;
  attributes: Map<string, string>;
  content: string;
}

/** A worksheet row as written: its place (0-based), its attributes and its cells. */
export interface WrittenRow {
  row: number;
  attributes: Map<string, string>;
  cells: WrittenCell[];
}

/** A cell's or row's place: after the last one when it has no `r`, as Excel reads a file without them; its own
 *  when `r` reads; null when `r` does not read or the place is past Excel's grid, so it is left out and stays locked. */
function placeOf(written: string | undefined, read: (text: string) => number | null, last: number, limit: number): number | null {
  const place = written === undefined ? last + 1 : read(written);
  return place !== null && place < limit ? place : null;
}

const rowNumber = (text: string): number | null => {
  const row = Number(text);
  return text !== "" && Number.isInteger(row) && row >= 1 ? row - 1 : null;
};

/** The column a cell's `r` names, when it names a cell of `row` itself; null for any other `r`. */
const columnIn =
  (row: number) =>
  (text: string): number | null => {
    const at = parseSingleCellRef(text);
    return at !== null && at.row === row ? at.col : null;
  };

/** One row's cells, in the order written. */
function rowCells(inner: string, row: number): WrittenCell[] {
  const placed = elementsOf(inner, "c").reduce<{ cells: WrittenCell[]; last: number }>(
    (walk, { attributes: tag, content }) => {
      const attributes = attributesOf(tag);
      const col = placeOf(attributes.get("r"), columnIn(row), walk.last, EXCEL_COLUMNS);
      if (col === null) return walk;
      walk.cells.push({ col, format: attributes.get("s"), attributes, content });
      return { cells: walk.cells, last: col };
    },
    { cells: [], last: -1 },
  );
  return placed.cells;
}

/** Each `<row>` of a worksheet with its cells. */
export function writtenRows(markup: string): WrittenRow[] {
  return elementsOf(markup, "row").reduce<{ rows: WrittenRow[]; last: number }>(
    (walk, { attributes: tag, content: inner }) => {
      const attributes = attributesOf(tag);
      const row = placeOf(attributes.get("r"), rowNumber, walk.last, EXCEL_ROWS);
      if (row === null) return walk;
      walk.rows.push({ row, attributes, cells: rowCells(inner, row) });
      return { rows: walk.rows, last: row };
    },
    { rows: [], last: -1 },
  ).rows;
}

/** The columns an unwritten cell of an unformatted row is unlocked in: format 0's, or its `<col>`'s style. */
function unlockedColumns(markup: string, formats: readonly boolean[]): Run[] {
  const styled = tagsOf(markup, "col").flatMap((col): Span[] => {
    const [first, last] = [Number(col.get("min")) - 1, Number(col.get("max")) - 1];
    return Number.isInteger(first) && Number.isInteger(last) && first >= 0 && last >= first
      ? [{ run: [first, last], unlocked: unlockedBy(formats, col.get("style")) }]
      : [];
  });
  const base: Run[] = unlockedBy(formats, "0") ? [[0, EXCEL_COLUMNS - 1]] : [];
  return overlaid(base, lastWins(styled, EXCEL_COLUMNS), EXCEL_COLUMNS);
}

/** A worksheet's locks over the loaded grid: `sheet`'s data rows and columns, and any written cell past them,
 *  unless its rows were cut short. */
function cellLocks(markup: string, formats: readonly boolean[], data: SpreadsheetSheet["data"], cutShort: boolean): CellLocks {
  const rows = writtenRows(markup);
  const cells = rows.flatMap(({ row, cells: written }) => written.map(({ col, format }) => ({ row, col, unlocked: unlockedBy(formats, format) })));
  const formatted = rows.filter(({ attributes }) => isOn(attributes.get("customFormat")));
  const widest = data.reduce((most, row) => Math.max(most, row.length), 0);
  const height = cutShort ? data.length : cells.reduce((most, cell) => Math.max(most, cell.row + 1), data.length);
  const width = cells.reduce((most, cell) => (cell.row < height ? Math.max(most, cell.col + 1) : most), widest);
  return {
    cells,
    rows: new Map(formatted.map(({ row, attributes }) => [row, unlockedBy(formats, attributes.get("s"))])),
    columns: unlockedColumns(markup, formats),
    height,
    width,
    dataRows: data.length,
  };
}

/** The options `element` sets that a protected sheet here does not keep. */
const optionsNotKept = (element: ReadonlyMap<string, string>): string[] => [
  ...ALLOWS_NOT_KEPT.filter((option) => isOff(element.get(option))),
  ...LIMITS_NOT_KEPT.filter((option) => isOn(element.get(option))),
];

/** A protected sheet's `protection`: `true` when it unlocks and allows nothing. */
function protectionValue(unlocked: readonly string[], element: ReadonlyMap<string, string>): true | { unlocked?: string[]; allow?: string[] } {
  const allow = PROTECTED_ACTIONS.filter((action) => isOff(element.get(action)));
  if (unlocked.length === 0 && allow.length === 0) return true;
  return { ...(unlocked.length > 0 ? { unlocked: [...unlocked] } : {}), ...(allow.length > 0 ? { allow } : {}) };
}

interface ProtectedSheet {
  sheet: SpreadsheetSheet;
  passworded: boolean;
  options: string[];
  cut: boolean;
}

/** `sheet` with the protection its markup gives, or null when the markup does not protect it. */
export function protectedSheet(sheet: SpreadsheetSheet, sheetXml: string, formats: readonly boolean[], cutShort: boolean): ProtectedSheet | null {
  const markup = plainXmlMarkup(sheetXml);
  const element = tagsOf(markup, "sheetProtection")[0];
  if (element === undefined || !isOn(element.get("sheet"))) return null;
  const { ranges, cut } = unlockedRanges(cellLocks(markup, formats, sheet.data, cutShort));
  return {
    sheet: { ...sheet, protection: protectionValue(ranges, element) },
    passworded: element.has("password") || element.has("hashValue"),
    options: optionsNotKept(element),
    cut,
  };
}

/** What reading protection back kept and left out, from the sheets it protected. */
function reportOf(found: readonly ProtectedSheet[]): ProtectionImportReport {
  const names = (keep: (entry: ProtectedSheet) => boolean): string[] => found.filter(keep).map((entry) => entry.sheet.name);
  return {
    protectedSheets: names(() => true),
    passworded: names((entry) => entry.passworded),
    optionsNotKept: found.filter((entry) => entry.options.length > 0).map((entry) => ({ sheet: entry.sheet.name, options: entry.options })),
    cut: names((entry) => entry.cut),
  };
}

/** `sheets` with the protection each worksheet's markup gives; `cutShort` names the sheets whose rows were cut. */
export function withImportedProtection(
  sheets: readonly SpreadsheetSheet[],
  partText: (part: string) => string,
  cutShort: ReadonlySet<string>,
): { sheets: SpreadsheetSheet[]; report: ProtectionImportReport } {
  const relationships = plainXmlMarkup(partText("xl/_rels/workbook.xml.rels"));
  const parts = worksheetParts(plainXmlMarkup(partText("xl/workbook.xml")), relationships);
  const formats = unlockedFormats(partText(stylesPart(relationships)));
  const read = sheets.map((sheet) => {
    const part = parts.get(sheet.name);
    return part === undefined ? null : protectedSheet(sheet, partText(part), formats, cutShort.has(sheet.name));
  });
  const found = read.flatMap((entry) => (entry === null ? [] : [entry]));
  return { sheets: sheets.map((sheet, index) => read[index]?.sheet ?? sheet), report: reportOf(found) };
}
