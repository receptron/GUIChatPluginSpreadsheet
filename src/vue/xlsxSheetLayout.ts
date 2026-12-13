// A sheet's layout in an .xlsx file: column widths and hidden columns, row heights and hidden rows as
// SheetJS's `!cols` and `!rows`, wherever they lie, and frozen panes written into the
// sheet's `<sheetView>`, which SheetJS does not write. Pure: layout in, SheetJS entries and XML text out.

import type * as XLSX from "xlsx";
import type { AxisSpan } from "../core/axisSpans";
import type { Freeze } from "../core/sheetLayout";
import { indexToColumn } from "agentcalc/internal/parser";
import { excelColumnWidth, excelRowPoints } from "../core/excelUnits";

/** One entry per index a span of `spans` (sorted, disjoint) covers, at its index; the others, and a span's that sets nothing
 *  Excel stores (shown, at no size), left as holes, which SheetJS skips. */
function entriesOf<T extends object>(spans: readonly AxisSpan[], entryOf: (span: AxisSpan) => T): T[] {
  const entries: T[] = [];
  spans.forEach((span) => {
    if (Object.keys(entryOf(span)).length === 0) return;
    Array.from({ length: span.last - span.first + 1 }, (_, offset) => span.first + offset).forEach((index) => {
      entries[index] = entryOf(span);
    });
  });
  return entries;
}

/** The outline level SheetJS writes as `outlineLevel`; 0 on a collapsed summary outside any group, so it is still written. */
const levelInfo = ({ level, collapsed }: AxisSpan): { level?: number } => (level !== undefined ? { level } : collapsed === true ? { level: 0 } : {});

const columnInfo = (span: AxisSpan): XLSX.ColInfo => ({
  ...(span.size === undefined ? {} : { width: excelColumnWidth(span.size) }),
  ...(span.hidden === true ? { hidden: true } : {}),
  ...levelInfo(span),
});

const rowInfo = (span: AxisSpan): XLSX.RowInfo => ({
  ...(span.size === undefined ? {} : { hpt: excelRowPoints(span.size) }),
  ...(span.hidden === true ? { hidden: true } : {}),
  ...levelInfo(span),
});

/** `!cols` for every column the layout sets something on. */
export const columnInfos = (spans: readonly AxisSpan[]): XLSX.ColInfo[] => entriesOf(spans, columnInfo);

/** `!rows` for every row the layout sets something on; SheetJS writes those past the used range as rows without cells. */
export const rowInfos = (spans: readonly AxisSpan[]): XLSX.RowInfo[] => entriesOf(spans, rowInfo);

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
