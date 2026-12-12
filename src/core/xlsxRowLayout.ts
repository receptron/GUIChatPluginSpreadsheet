// A worksheet's rows as its markup lays them out: each `<row>` the sheet data writes, and the sheet's default row
// (`<sheetFormatPr>`) for every row it does not. A row written without a height takes the default row's; `zeroHeight`
// hides only the rows left out, as Excel reads it. Pure.

import type { AxisParts, AxisSpan } from "./axisSpans";
import { rowHeightPx } from "./excelUnits";
import { EXCEL_ROWS, TALLEST_ROW_PX } from "./sheetLayout";
import { joinedSpans, sizeParts, withHiddenFlag, withOutlineParts, type SizeUnit } from "./xlsxAxisParts";
import { childNamed, XML_PREFIX, type ChildElement } from "./xlsxWorksheetMarkup";
import { xmlElements } from "./xmlElements";
import { attributesOf } from "./xlsxDataTableImport";

const ROW_HEIGHT: SizeUnit = { toPx: rowHeightPx, largestPx: TALLEST_ROW_PX };
const ROW_NUMBER = /^\s*\d{1,7}\s*$/;

/** What the default row sets: its height when set by hand, hidden when rows are hidden unless written. */
const defaultRowParts = (format: ReadonlyMap<string, string> | undefined): AxisParts =>
  format === undefined ? {} : withHiddenFlag(sizeParts(format.get("defaultRowHeight"), format.get("customHeight"), ROW_HEIGHT), format.get("zeroHeight"));

/** What one written `<row>` sets: its own height, else the default row's; hidden when it says so. */
function writtenRowParts(row: ReadonlyMap<string, string>, defaultSize: number | undefined): AxisParts {
  const height = row.get("ht");
  const sized = height === undefined ? (defaultSize === undefined ? {} : { size: defaultSize }) : sizeParts(height, row.get("customHeight"), ROW_HEIGHT);
  return withOutlineParts(withHiddenFlag(sized, row.get("hidden")), row);
}

/** The 0-based row a `<row>` writes: its `r`, else the row after the one before it; -1 off the sheet. */
function rowIndex(written: string | undefined, previous: number): number {
  if (written === undefined) return previous + 1;
  const index = ROW_NUMBER.test(written) ? Number(written) - 1 : -1;
  return index < EXCEL_ROWS ? index : -1;
}

/** Each row `sheetData` writes, by 0-based index, with what it sets; a later `<row>` for the same row wins. */
function writtenRows(sheetData: string, defaultSize: number | undefined): Map<number, AxisParts> {
  const rows = new Map<number, AxisParts>();
  const at = { previous: -1 };
  xmlElements(sheetData, `${XML_PREFIX}row`).forEach(({ attributes }) => {
    const row = attributesOf(attributes);
    const index = rowIndex(row.get("r"), at.previous);
    at.previous = index;
    if (index >= 0) rows.set(index, writtenRowParts(row, defaultSize));
  });
  return rows;
}

/** The spans of rows between the sorted `written` indexes, each with `parts`; none when `parts` sets nothing. */
function gapSpans(written: readonly number[], parts: AxisParts): AxisSpan[] {
  if (Object.keys(parts).length === 0) return [];
  const bounds = [-1, ...written, EXCEL_ROWS];
  return bounds.slice(1).flatMap((next, index): AxisSpan[] => {
    const first = (bounds[index] ?? next) + 1;
    return first < next ? [{ first, last: next - 1, ...parts }] : [];
  });
}

/** The rows a worksheet lays out, from its children (for `<sheetFormatPr>`) and its sheet data: sorted, disjoint,
 *  adjacent spans setting the same parts joined. */
export function rowSpans(children: readonly ChildElement[], sheetData: string): AxisSpan[] {
  const fallback = defaultRowParts(childNamed(children, "sheetFormatPr")?.attributes);
  const rows = writtenRows(sheetData, fallback.size);
  const written = [...rows.keys()].toSorted((a, b) => a - b);
  const own = written.flatMap((index): AxisSpan[] => {
    const parts = rows.get(index) ?? {};
    return Object.keys(parts).length === 0 ? [] : [{ first: index, last: index, ...parts }];
  });
  return joinedSpans([...gapSpans(written, fallback), ...own].toSorted((a, b) => a.first - b.first));
}
