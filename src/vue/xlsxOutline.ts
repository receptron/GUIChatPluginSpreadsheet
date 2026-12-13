// A sheet's outline (Excel's Group) in an .xlsx file. SheetJS writes each row's and column's `outlineLevel` from `!rows` /
// `!cols` `level`, but not `collapsed`, nor `<sheetFormatPr>`'s `outlineLevelRow` / `outlineLevelCol`, which Excel reads to
// draw the outline; and it also writes a `level` attribute on `<col>`, which CT_Col does not have. Pure.

import type { AxisSpan } from "../core/axisSpans";
import type { SheetLayout } from "../core/sheetLayout";
import { AFTER_SHEET_FORMAT, ORDINARY_ROW_POINTS, ROW, SHEET_FORMAT } from "./xlsxDefaultRow";

const COL = /<col\b([^>]*?)(\/?)>/g;
const COL_LEVEL = /\s+level="\d+"/;
const COL_MIN = /\bmin="(\d+)"/;
const SHEET_FORMAT_ATTRIBUTES = /^<sheetFormatPr\b([^>]*?)\/>$/;

const inOutline = ({ level, collapsed }: AxisSpan): boolean => level !== undefined || collapsed === true;

/** Whether `layout` groups any row or column, or marks one collapsed. */
export const hasOutline = (layout: SheetLayout): boolean => layout.rows.some(inOutline) || layout.columns.some(inOutline);

/** The deepest outline level of `spans`, 0 for none. */
const deepestLevel = (spans: readonly AxisSpan[]): number => spans.reduce((deepest, { level }) => Math.max(deepest, level ?? 0), 0);

/** The 0-based indexes `spans` mark collapsed. */
const collapsedIndexes = (spans: readonly AxisSpan[]): Set<number> =>
  new Set(
    spans.filter(({ collapsed }) => collapsed === true).flatMap(({ first, last }) => Array.from({ length: last - first + 1 }, (_, offset) => first + offset)),
  );

/** `sheetXml`'s `<col>`s without SheetJS's `level`, each of `collapsed` (one `<col>` per column, as SheetJS writes them) marked. */
function withColumnsMarked(sheetXml: string, collapsed: ReadonlySet<number>): string {
  return sheetXml.replace(COL, (_, attributes: string, closed: string) => {
    const kept = attributes.replace(COL_LEVEL, "");
    const index = Number(COL_MIN.exec(kept)?.[1] ?? "0") - 1;
    return `<col${kept}${collapsed.has(index) ? ' collapsed="1"' : ""}${closed}>`;
  });
}

/** `sheetXml` with each `<row>` of `collapsed` marked. */
function withRowsMarked(sheetXml: string, collapsed: ReadonlySet<number>): string {
  if (collapsed.size === 0) return sheetXml;
  return sheetXml.replace(ROW, (whole, number: string, attributes: string, closed: string) =>
    collapsed.has(Number(number) - 1) ? `<row r="${number}"${attributes} collapsed="1"${closed}>` : whole,
  );
}

/** `sheetXml`'s `<sheetFormatPr>` saying how deep the outline goes, added at its place when the sheet has none. */
function withOutlineLevels(sheetXml: string, rows: number, columns: number): string {
  const levels = `${rows > 0 ? ` outlineLevelRow="${rows}"` : ""}${columns > 0 ? ` outlineLevelCol="${columns}"` : ""}`;
  if (levels === "") return sheetXml;
  const format = SHEET_FORMAT.exec(sheetXml)?.[0];
  if (format !== undefined) return sheetXml.replace(SHEET_FORMAT, `<sheetFormatPr${SHEET_FORMAT_ATTRIBUTES.exec(format)?.[1] ?? ""}${levels}/>`);
  const at = AFTER_SHEET_FORMAT.exec(sheetXml)?.index;
  return at === undefined ? sheetXml : `${sheetXml.slice(0, at)}<sheetFormatPr defaultRowHeight="${ORDINARY_ROW_POINTS}"${levels}/>${sheetXml.slice(at)}`;
}

/** `sheetXml` with `layout`'s outline as Excel stores it; as it is when the layout has none. */
export function withOutline(sheetXml: string, layout: SheetLayout): string {
  if (!hasOutline(layout)) return sheetXml;
  const marked = withRowsMarked(withColumnsMarked(sheetXml, collapsedIndexes(layout.columns)), collapsedIndexes(layout.rows));
  return withOutlineLevels(marked, deepestLevel(layout.rows), deepestLevel(layout.columns));
}
