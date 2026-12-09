// A sheet's layout in an .xlsx file: column widths and hidden columns, row heights and hidden rows as
// SheetJS's `!cols` and `!rows`, within the sheet's used range, and frozen panes written into the
// sheet's `<sheetView>`, which SheetJS does not write. Pure: layout in, SheetJS entries and XML text out.

import type * as XLSX from "xlsx";
import { spanAt, type AxisSpan } from "../core/axisSpans";
import type { Freeze } from "../core/sheetLayout";
import { indexToColumn } from "../engine/parser";

// Excel measures a column in widths of the default font's widest digit (Calibri 11's is 7 pixels), kept to 1/256.
const DIGIT_WIDTH_PX = 7;
const WIDTH_STEPS = 256;
const POINTS_PER_PX = 0.75;

/** A width in pixels as the `width` Excel stores. */
export const excelColumnWidth = (px: number): number => Math.round((px / DIGIT_WIDTH_PX) * WIDTH_STEPS) / WIDTH_STEPS;

/** A height in pixels as the points Excel stores. */
export const excelRowPoints = (px: number): number => px * POINTS_PER_PX;

/** One entry per index below `count` that `spans` set something on, at its index; the others left as holes, which SheetJS skips. */
function entriesAt<T>(spans: readonly AxisSpan[], count: number, entryOf: (span: AxisSpan) => T): T[] {
  const entries: T[] = [];
  Array.from({ length: count }, (_, index) => index).forEach((index) => {
    const span = spanAt(spans, index);
    if (span !== undefined) entries[index] = entryOf(span);
  });
  return entries;
}

const columnInfo = ({ size, hidden }: AxisSpan): XLSX.ColInfo => ({
  ...(size === undefined ? {} : { width: excelColumnWidth(size) }),
  ...(hidden === true ? { hidden } : {}),
});

const rowInfo = ({ size, hidden }: AxisSpan): XLSX.RowInfo => ({
  ...(size === undefined ? {} : { hpt: excelRowPoints(size) }),
  ...(hidden === true ? { hidden } : {}),
});

/** `!cols` for the first `count` columns. */
export const columnInfos = (spans: readonly AxisSpan[], count: number): XLSX.ColInfo[] => entriesAt(spans, count, columnInfo);

/** `!rows` for the first `count` rows. */
export const rowInfos = (spans: readonly AxisSpan[], count: number): XLSX.RowInfo[] => entriesAt(spans, count, rowInfo);

const ACTIVE_PANE: Readonly<Record<"both" | "rows" | "columns", string>> = { both: "bottomRight", rows: "bottomLeft", columns: "topRight" };

/** The frozen pane of `freeze`, or "" for none. */
export function paneXml({ rows, columns }: Freeze): string {
  if (rows === 0 && columns === 0) return "";
  const active = rows > 0 && columns > 0 ? ACTIVE_PANE.both : rows > 0 ? ACTIVE_PANE.rows : ACTIVE_PANE.columns;
  const splits = `${columns > 0 ? ` xSplit="${columns}"` : ""}${rows > 0 ? ` ySplit="${rows}"` : ""}`;
  return `<pane${splits} topLeftCell="${indexToColumn(columns)}${rows + 1}" activePane="${active}" state="frozen"/>`;
}

const EMPTY_SHEET_VIEW = /<sheetView\b([^>]*?)\/>/;
const OPEN_SHEET_VIEW = /<sheetView\b[^>]*>/;

/** `sheetXml` with `freeze`'s pane first in its sheet view, as CT_SheetView orders it; as it is without a pane or a sheet view. */
export function withFrozenPane(sheetXml: string, freeze: Freeze): string {
  const pane = paneXml(freeze);
  if (pane === "") return sheetXml;
  if (EMPTY_SHEET_VIEW.test(sheetXml)) return sheetXml.replace(EMPTY_SHEET_VIEW, (_, attributes: string) => `<sheetView${attributes}>${pane}</sheetView>`);
  return sheetXml.replace(OPEN_SHEET_VIEW, (open) => `${open}${pane}`);
}
