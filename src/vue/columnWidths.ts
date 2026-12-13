// Column widths the workbook stores and those a person sets by dragging a column letter's edge, which
// last only while the card shows the workbook. Until the first drag a sheet without stored widths sizes
// its columns to their content; once a column has a width every column has one, the others keeping the
// width they had, and the table is laid out fixed so a column can be narrower than its text, which is
// cut with an ellipsis.

import { columnToIndex } from "agentcalc/internal/parser";

export const MIN_COLUMN_WIDTH_PX = 32;
export const MAX_COLUMN_WIDTH_PX = 1200;
/** The width of a column that appears after the widths were taken, such as one an edit added. */
export const DEFAULT_COLUMN_WIDTH_PX = 100;

export interface SheetWidths {
  /** Each column's width, by column index. */
  widths: ReadonlyMap<number, number>;
  /** Each column's width before any drag, which a double-click on its edge goes back to. */
  natural: ReadonlyMap<number, number>;
  /** The width of the row numbers' column. */
  corner: number;
}

/** The widths the table had when a drag began, as measured on screen. */
/** Whether the widths kept for the sheet now shown were taken from stored widths it no longer stores, and so must be taken
 *  afresh: `seen` is what that sheet stored when last shown (undefined if never), `stored` what it stores now. A switch to
 *  another sheet can come with a change to what it stores, as when an undo shows the sheet whose width it took back. */
export const storedWidthsChanged = (seen: string | undefined, stored: string, sheetSwitched: boolean): boolean =>
  sheetSwitched ? seen !== undefined && seen !== stored : seen !== stored;

export interface MeasuredWidths {
  corner: number;
  columns: ReadonlyMap<number, number>;
}

/** `px` rounded and kept between the narrowest width and `widest`; a non-number is the default. */
export function clampWidth(px: number, widest: number = MAX_COLUMN_WIDTH_PX): number {
  if (!Number.isFinite(px)) return DEFAULT_COLUMN_WIDTH_PX;
  return Math.min(widest, Math.max(MIN_COLUMN_WIDTH_PX, Math.round(px)));
}

/** The widths a drag works on: those already set, or else the ones measured, which become the natural widths too. */
export function widthsAtDragStart(current: SheetWidths | null, measured: MeasuredWidths): SheetWidths {
  if (current) return current;
  // A column wider than a drag may make it keeps its width, so the drag starts where the column is.
  const columns = new Map([...measured.columns].map(([col, px]) => [col, clampWidth(px, Number.POSITIVE_INFINITY)]));
  return { widths: columns, natural: columns, corner: clampWidth(measured.corner, Number.POSITIVE_INFINITY) };
}

/** The widths of a sheet that stores some: those it stores, and for the other columns the width they were measured at. */
export function widthsFromStored(measured: MeasuredWidths, stored: ReadonlyMap<number, number>): SheetWidths {
  const atStart = widthsAtDragStart(null, measured);
  return { ...atStart, widths: new Map([...atStart.widths, ...stored]) };
}

/** The width `col` shows at in `sheet`. */
export const widthOf = (sheet: SheetWidths, col: number): number => sheet.widths.get(col) ?? sheet.natural.get(col) ?? DEFAULT_COLUMN_WIDTH_PX;

/** `sheet` with `col` at `px`, kept within the allowed widths; a column measured wider than the widest may stay as wide. */
export function withWidth(sheet: SheetWidths, col: number, px: number): SheetWidths {
  const widest = Math.max(MAX_COLUMN_WIDTH_PX, sheet.natural.get(col) ?? 0);
  return { ...sheet, widths: new Map(sheet.widths).set(col, clampWidth(px, widest)) };
}

/** `sheet` with `col` back at its natural width; null once every column is, so the table sizes to its content again. */
export function withNaturalWidth(sheet: SheetWidths, col: number): SheetWidths | null {
  const widths = new Map(sheet.widths);
  widths.delete(col);
  const natural = sheet.natural.get(col);
  if (natural !== undefined) widths.set(col, natural);
  const allNatural = [...widths].every(([column, px]) => sheet.natural.get(column) === px);
  return allNatural ? null : { ...sheet, widths };
}

const COLUMN_HEADING_ID = /id="spreadsheet-table-col-([A-Z]+)"/g;

/** The columns whose letters the table shows, in order. */
export const headingColumns = (html: string): number[] => [...html.matchAll(COLUMN_HEADING_ID)].flatMap((match) => (match[1] ? [columnToIndex(match[1])] : []));

const FIXED_TABLE_CLASS = "ss-fixed";
const TABLE_OPEN = /<table([^>]*)>/;

/** `html` with `sheet`'s widths: a column group giving each column its width, and the table laid out
 *  fixed at their sum. A table without column letters is returned as it is. */
export function withColumnWidths(html: string, sheet: SheetWidths): string {
  const columns = headingColumns(html);
  if (columns.length === 0 || !TABLE_OPEN.test(html)) return html;
  const widths = columns.map((col) => widthOf(sheet, col));
  const total = widths.reduce((sum, px) => sum + px, sheet.corner);
  const cols = [sheet.corner, ...widths].map((px) => `<col style="width:${px}px">`).join("");
  return html.replace(
    TABLE_OPEN,
    (_, attributes: string) => `<table${attributes} class="${FIXED_TABLE_CLASS}" style="width:${total}px"><colgroup>${cols}</colgroup>`,
  );
}

const RESIZE_HANDLE_CLASS = "ss-col-resize";
export const RESIZE_COLUMN_ATTRIBUTE = "data-resize-col";
const COLUMN_HEADING = /(<th scope="col" id="spreadsheet-table-col-([A-Z]+)"[^>]*>[\s\S]*?)<\/th>/g;

/** `html` with a drag handle at the right edge of every column letter. */
export function withResizeHandles(html: string): string {
  return html.replace(
    COLUMN_HEADING,
    (_, heading: string, letters: string) =>
      `${heading}<span class="${RESIZE_HANDLE_CLASS}" ${RESIZE_COLUMN_ATTRIBUTE}="${columnToIndex(letters)}" aria-hidden="true"></span></th>`,
  );
}
