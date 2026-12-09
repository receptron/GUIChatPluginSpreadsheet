// A span of rows long enough to be most of the sheet, written as Excel writes "every row from here down": the sheet's default
// row in `<sheetFormatPr>` (`zeroHeight` hides it, `customHeight` sizes it) instead of one `<row>` per row, which for a span to
// the sheet's end writes every row the sheet has. Every row outside the span then needs its own `<row>`, or it would take the
// default too, so the form is used only when that writes fewer rows; a row inside it the worksheet writes for its cells is
// marked hidden in the XML when the default row is. Pure.

import type * as XLSX from "xlsx";
import type { AxisSpan } from "../core/axisSpans";
import { EXCEL_ROWS } from "../core/sheetLayout";
import { excelRowPoints, rowInfos } from "./xlsxSheetLayout";

// The height of a row Excel has not sized, for the default font the download's cells are written in.
const ORDINARY_ROW_POINTS = 15;

/** The `!rows` to write and the span the sheet's default row stands for, or null when every row is written one by one. */
export interface RowLayout {
  rows: XLSX.RowInfo[];
  defaultRow: AxisSpan | null;
}

const lengthOf = ({ first, last }: AxisSpan): number => last - first + 1;

const setsSome = ({ size, hidden }: AxisSpan): boolean => size !== undefined || hidden === true;

/** The longest span of `spans` that Excel stores something for, when writing the others and every row no span sets
 *  makes fewer `<row>`s than writing each row the spans cover. */
export function defaultRowSpan(spans: readonly AxisSpan[]): AxisSpan | null {
  const stored = spans.filter(setsSome);
  const longest = stored.reduce<AxisSpan | null>((found, span) => (found === null || lengthOf(span) > lengthOf(found) ? span : found), null);
  const oneByOne = stored.reduce((sum, span) => sum + lengthOf(span), 0);
  return longest !== null && EXCEL_ROWS - lengthOf(longest) < oneByOne ? longest : null;
}

/** A row outside the default one as it must be written so it keeps the ordinary height, and shows unless it is hidden itself. */
const outsideDefault = (entry: XLSX.RowInfo | undefined, defaultRow: AxisSpan): XLSX.RowInfo =>
  defaultRow.size === undefined || entry?.hpt !== undefined ? { ...entry } : { ...entry, hpt: ORDINARY_ROW_POINTS };

const indexesOutside = ({ first, last }: AxisSpan): number[] => [
  ...Array.from({ length: first }, (_, index) => index),
  ...Array.from({ length: EXCEL_ROWS - 1 - last }, (_, offset) => last + 1 + offset),
];

/** `!rows` for `spans`, with defaultRowSpan's span left to the sheet's default row (withDefaultRow). */
export function rowLayout(spans: readonly AxisSpan[]): RowLayout {
  const defaultRow = defaultRowSpan(spans);
  if (defaultRow === null) return { rows: rowInfos(spans), defaultRow: null };
  const rows = rowInfos(spans.filter((span) => span !== defaultRow));
  indexesOutside(defaultRow).forEach((index) => {
    rows[index] = outsideDefault(rows[index], defaultRow);
  });
  return { rows, defaultRow };
}

/** The `<sheetFormatPr>` of `defaultRow`. */
export function sheetFormatXml({ size, hidden }: AxisSpan): string {
  const height = size === undefined ? ORDINARY_ROW_POINTS : excelRowPoints(size);
  return `<sheetFormatPr defaultRowHeight="${height}"${size === undefined ? "" : ' customHeight="1"'}${hidden === true ? ' zeroHeight="1"' : ""}/>`;
}

const SHEET_FORMAT = /<sheetFormatPr\b[^>]*\/>/;
// What follows <sheetFormatPr> in CT_Worksheet's order, and every sheet SheetJS writes has.
const AFTER_SHEET_FORMAT = /<(?:cols|sheetData)\b/;

const ROW = /<row r="(\d+)"([^>]*?)(\/?)>/g;

/** `sheetXml` with each `<row>` inside a hidden `defaultRow` hidden: a row written for its cells shows otherwise, as Excel
 *  reads `zeroHeight` only for rows the file leaves out. */
function withRowsHiddenIn(sheetXml: string, { first, last, hidden }: AxisSpan): string {
  if (hidden !== true) return sheetXml;
  return sheetXml.replace(ROW, (whole, number: string, attributes: string, closed: string) => {
    const index = Number(number) - 1;
    const inside = index >= first && index <= last && !/\bhidden=/.test(attributes);
    return inside ? `<row r="${number}"${attributes} hidden="1"${closed}>` : whole;
  });
}

/** `sheetXml` with `defaultRow` as its sheet's default row; as it is without one. */
export function withDefaultRow(sheetXml: string, defaultRow: AxisSpan | null): string {
  if (defaultRow === null) return sheetXml;
  const format = sheetFormatXml(defaultRow);
  const rowsHidden = withRowsHiddenIn(sheetXml, defaultRow);
  if (SHEET_FORMAT.test(rowsHidden)) return rowsHidden.replace(SHEET_FORMAT, format);
  const at = AFTER_SHEET_FORMAT.exec(rowsHidden)?.index;
  return at === undefined ? rowsHidden : `${rowsHidden.slice(0, at)}${format}${rowsHidden.slice(at)}`;
}
