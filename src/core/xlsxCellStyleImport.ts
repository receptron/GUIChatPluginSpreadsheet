// An opened .xlsx's cell styles placed on its sheets: each cell the worksheet writes with a format (`<c s>`) takes
// that format's style as its `s`. A styled blank cell, which SheetJS does not load, is added to the grid while the grid
// stays within the cells a sheet loads; a row's or column's own format, which reaches cells the file does not write,
// is not kept and is named. Pure: the package's parts in.

import { attributesOf, isOn, worksheetParts } from "./xlsxDataTableImport";
import { elementsOf } from "./xmlElements";
import { plainXmlMarkup } from "./xmlLexical";
import { stylesPart, writtenRows, type WrittenRow } from "./xlsxProtectionImport";
import { cellFormats, changesDefaultFont, type ImportedFormat, type StyleLoss } from "./xlsxStyleImport";
import { IMPORT_LIMITS } from "./importCellBudget";
import { defaultFont, MAX_IMPORTED_RUN_CHARACTERS, sharedRuns, sharedStringsPart, withSheetRuns, type RunSources } from "./xlsxRunsImport";
import type { CellStyle } from "./cellStyle";
import type { SpreadsheetSheet, StorableCell } from "./types";

/** What a sheet's formats set that was not kept: the parts by kind, and whether a row or column had its own. */
export type SheetStyleLoss = StyleLoss | "row or column" | "unread format" | "rich text";

export interface StyleImportReport {
  /** Each sheet that lost part of a style, with what it lost. */
  lost: { sheet: string; parts: SheetStyleLoss[] }[];
  /** The sheets whose styled blank cells past the cells loaded were left out. */
  blanksLeftOut: string[];
  /** Whether the workbook's default font, which every cell takes, differs from the one the Download writes. */
  defaultFont: boolean;
}

interface StyledCell {
  row: number;
  col: number;
  style: CellStyle;
}

interface SheetStyles {
  cells: StyledCell[];
  lost: SheetStyleLoss[];
}

// A cell written without `s` takes format 0, as OOXML defines it.
const CELL_DEFAULT_FORMAT = "0";

const formatAt = (formats: readonly ImportedFormat[], index: string | undefined): ImportedFormat | undefined =>
  index === undefined ? undefined : formats[Number(index)];

/** Whether a format index names a format past those read: past the cap, or one the styles part does not list. */
const isUnreadFormat = (formats: readonly ImportedFormat[], index: string | undefined): boolean => {
  const at = Number(index);
  return index !== undefined && Number.isSafeInteger(at) && at > 0 && at >= formats.length;
};

/** Whether a format index names a format that sets a style or a part not kept. */
const formatSets = (formats: readonly ImportedFormat[], index: string | undefined): boolean => {
  const format = formatAt(formats, index);
  return format !== undefined && index !== "0" && (format.style !== null || format.lost.length > 0);
};

/** Whether a row (`customFormat`) or a column (`<col style>`) carries a format of its own that sets something. */
function hasOwnLineFormat(markup: string, rows: readonly WrittenRow[], formats: readonly ImportedFormat[]): boolean {
  const row = rows.some(({ attributes }) => isOn(attributes.get("customFormat")) && formatSets(formats, attributes.get("s")));
  return row || elementsOf(markup, "col").some(({ attributes }) => formatSets(formats, attributesOf(attributes).get("style")));
}

/** A worksheet's styled cells and what its formats set that was not kept. */
function sheetStyles(sheetXml: string, formats: readonly ImportedFormat[]): SheetStyles {
  const markup = plainXmlMarkup(sheetXml);
  const rows = writtenRows(markup);
  const lost = new Set<SheetStyleLoss>();
  const cells = rows.flatMap(({ row, cells: written }) =>
    written.flatMap(({ col, format: index = CELL_DEFAULT_FORMAT }): StyledCell[] => {
      const format = formatAt(formats, index);
      format?.lost.forEach((part) => lost.add(part));
      if (isUnreadFormat(formats, index)) lost.add("unread format");
      return format?.style ? [{ row, col, style: format.style }] : [];
    }),
  );
  if (hasOwnLineFormat(markup, rows, formats)) lost.add("row or column");
  return { cells, lost: [...lost] };
}

/** `cell` with `style` as its style. */
function withStyle(cell: StorableCell | undefined, style: CellStyle): StorableCell {
  if (cell === null || cell === undefined) return { v: null, s: style };
  return typeof cell === "object" ? { ...cell, s: style } : { v: cell, s: style };
}

const rowsTaking = (cells: readonly StyledCell[], least: number): number => cells.reduce((most, cell) => Math.max(most, cell.row + 1), least);
const widestRow = (data: SpreadsheetSheet["data"]): number => data.reduce((most, row) => Math.max(most, row.length), 0);

/** Whether every styled cell can be placed: the grid they make stays within a sheet's cells, its rows not cut. */
function placesAll(data: SpreadsheetSheet["data"], cells: readonly StyledCell[], cutShort: boolean): boolean {
  if (cutShort) return false;
  const width = cells.reduce((most, cell) => Math.max(most, cell.col + 1), widestRow(data));
  const rows = rowsTaking(cells, data.length);
  return rows <= IMPORT_LIMITS.rows && rows * width <= IMPORT_LIMITS.cells;
}

/** `row` with `style` on its cell `col`, blanks added before it as needed. */
function styledRow(row: readonly StorableCell[], col: number, style: CellStyle): StorableCell[] {
  const padded = row.length > col ? [...row] : row.concat(Array.from({ length: col + 1 - row.length }, () => null));
  padded[col] = withStyle(padded[col], style);
  return padded;
}

/** `data` with each styled cell's style; a cell past the grid is placed only when `grow`. */
function styledData(data: SpreadsheetSheet["data"], cells: readonly StyledCell[], grow: boolean): { data: StorableCell[][]; placed: number } {
  const placed = cells.filter(({ row, col }) => grow || col < (data[row]?.length ?? 0));
  const grid = Array.from({ length: rowsTaking(placed, data.length) }, (_, row) => [...(data[row] ?? [])]);
  placed.forEach(({ row, col, style }) => {
    grid[row] = styledRow(grid[row] ?? [], col, style);
  });
  return { data: grid, placed: placed.length };
}

/** `sheet` with the styles its worksheet's cells are written with, and the lines naming what was not kept. */
function styledSheet(
  sheet: SpreadsheetSheet,
  sheetXml: string,
  formats: readonly ImportedFormat[],
  cut: boolean,
): { sheet: SpreadsheetSheet; lost: SheetStyleLoss[]; blanksLeftOut: boolean } {
  const { cells, lost } = sheetStyles(sheetXml, formats);
  if (cells.length === 0) return { sheet, lost, blanksLeftOut: false };
  const loaded = cut ? cells.filter(({ row }) => row < sheet.data.length) : cells;
  const { data, placed } = styledData(sheet.data, loaded, placesAll(sheet.data, loaded, cut));
  return { sheet: { ...sheet, data }, lost, blanksLeftOut: placed < loaded.length };
}

/** What a workbook's rich text is read against, from its parts. */
function runSources(partText: (part: string) => string, relationships: string, stylesXml: string): RunSources {
  const sharedPart = sharedStringsPart(relationships);
  const shared = sharedRuns(plainXmlMarkup(sharedPart === null ? "" : partText(sharedPart)));
  const formats = cellFormats(stylesXml);
  return {
    shared,
    formats,
    plain: defaultFont(plainXmlMarkup(stylesXml)),
    budget: { left: MAX_IMPORTED_RUN_CHARACTERS, turnedAway: 0 },
    sharedHasRuns: shared.some((runs) => runs !== null),
  };
}

/** `sheets` with the styles and rich text each worksheet's cells are written with, and what was not kept. */
export function withImportedStyles(
  sheets: readonly SpreadsheetSheet[],
  partText: (part: string) => string,
  cutShort: ReadonlySet<string>,
): { sheets: SpreadsheetSheet[]; report: StyleImportReport } {
  const relationships = plainXmlMarkup(partText("xl/_rels/workbook.xml.rels"));
  const parts = worksheetParts(plainXmlMarkup(partText("xl/workbook.xml")), relationships);
  const stylesXml = partText(stylesPart(relationships));
  const report: StyleImportReport = { lost: [], blanksLeftOut: [], defaultFont: changesDefaultFont(stylesXml) };
  const sources = runSources(partText, relationships, stylesXml);
  const styled = sheets.map((sheet) => {
    const part = parts.get(sheet.name);
    return part === undefined ? sheet : reported(report, sheet.name, importedSheet(sheet, partText(part), sources, cutShort.has(sheet.name)));
  });
  return { sheets: styled, report };
}

/** An imported sheet, with what it did not keep added to `report`. */
function reported(report: StyleImportReport, name: string, imported: ReturnType<typeof importedSheet>): SpreadsheetSheet {
  if (imported.lost.length > 0) report.lost.push({ sheet: name, parts: imported.lost });
  if (imported.blanksLeftOut) report.blanksLeftOut.push(name);
  return imported.sheet;
}

/** `sheet` with the styles and rich text its worksheet (`sheetXml`) writes, what was not kept, and whether blanks were left out. */
function importedSheet(
  sheet: SpreadsheetSheet,
  sheetXml: string,
  sources: RunSources,
  cutShort: boolean,
): { sheet: SpreadsheetSheet; lost: SheetStyleLoss[]; blanksLeftOut: boolean } {
  const withStyles = styledSheet(sheet, sheetXml, sources.formats, cutShort);
  const withText = withSheetRuns(withStyles.sheet, plainXmlMarkup(sheetXml), sources);
  const runsLost: SheetStyleLoss[] = withText.runsLeftOut ? ["rich text"] : [];
  const lost: SheetStyleLoss[] = [...withStyles.lost, ...withText.lost, ...runsLost];
  return { sheet: withText.sheet, lost: [...new Set(lost)], blanksLeftOut: withStyles.blanksLeftOut };
}
