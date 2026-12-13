// A worksheet's layout as its markup writes it, read from `<worksheet>`'s own children: column widths and hidden
// columns (`<cols>`), row heights and hidden rows (xlsxRowLayout.ts), and the frozen pane of its first sheet view.
// A split pane that is not frozen has no counterpart in the layout; it is named so the reply can say so. Pure.

import type { AxisParts, AxisSpan } from "./axisSpans";
import { resolvedSpans, setParts } from "./axisSpans";
import { parseSingleCellRef } from "agentcalc/internal/formulaRefs";
import { columnWidthPx } from "./excelUnits";
import { EXCEL_COLUMNS, EXCEL_ROWS, WIDEST_COLUMN_PX, type Freeze } from "./sheetLayout";
import { joinedSpans, sizeParts, withHiddenFlag, withOutlineParts, type SizeUnit } from "./xlsxAxisParts";
import { rowSpans } from "./xlsxRowLayout";
import { childElements, childNamed, worksheetMarkup, type ChildElement } from "./xlsxWorksheetMarkup";
import { booleanText } from "./xlsxDataTableImport";

/** A worksheet's layout, and whether its first view splits its panes without freezing them. */
export interface MarkupLayout {
  columns: AxisSpan[];
  rows: AxisSpan[];
  freeze: Freeze;
  splitPane: boolean;
}

const COLUMN_WIDTH: SizeUnit = { toPx: columnWidthPx, largestPx: WIDEST_COLUMN_PX };
const NO_FREEZE: Freeze = { rows: 0, columns: 0 };
const FROZEN_STATES = new Set(["frozen", "frozenSplit"]);
const WHOLE_NUMBER = /^\s*\d{1,7}\s*$/;
// A split written as a decimal, as Google Sheets writes `xSplit="1.0"`.
const WHOLE_DECIMAL = /^\s*\d{1,7}(?:\.0*)?\s*$/;

const isOff = (flag: string | undefined): boolean => ["0", "false"].includes(booleanText(flag) ?? "");

/** What one `<col>` sets; a `hidden` it writes off stays false, so it shows columns an earlier `<col>` hid. */
function columnParts(col: ReadonlyMap<string, string>): AxisParts {
  const parts = withOutlineParts(withHiddenFlag(sizeParts(col.get("width"), col.get("customWidth"), COLUMN_WIDTH), col.get("hidden")), col);
  return parts.hidden === undefined && isOff(col.get("hidden")) ? { ...parts, hidden: false } : parts;
}

/** `span` without a `hidden` that is off; none when nothing else is left. */
function withoutShownFlag(span: AxisSpan): AxisSpan[] {
  if (span.hidden !== false) return [span];
  const parts = setParts({ ...span, hidden: undefined });
  return Object.keys(parts).length === 0 ? [] : [{ first: span.first, last: span.last, ...parts }];
}

/** The span one `<col>` covers with what it sets, or null when its columns cannot be read or it sets nothing. */
function columnSpanOf(col: ReadonlyMap<string, string>): AxisSpan | null {
  const [min, max] = [col.get("min") ?? "", col.get("max") ?? ""];
  if (!WHOLE_NUMBER.test(min) || !WHOLE_NUMBER.test(max)) return null;
  const [first, last] = [Number(min) - 1, Math.min(Number(max), EXCEL_COLUMNS) - 1];
  const parts = columnParts(col);
  return first < 0 || first > last || Object.keys(parts).length === 0 ? null : { first, last, ...parts };
}

/** The columns a worksheet's `<cols>` lay out: sorted, disjoint, a later `<col>` winning where two overlap. */
function columnSpans(children: readonly ChildElement[]): AxisSpan[] {
  const cols = children.filter(({ name }) => name === "cols").flatMap(({ content }) => childElements(content).filter(({ name }) => name === "col"));
  const spans = cols.flatMap(({ attributes }) => columnSpanOf(attributes) ?? []);
  return joinedSpans(resolvedSpans(spans).flatMap(withoutShownFlag));
}

/** A split's count of rows or columns, 0 when it has none; null when it cannot be read. */
function splitCount(written: string | undefined): number | null {
  if (written === undefined) return 0;
  return WHOLE_DECIMAL.test(written) ? Math.trunc(Number(written)) : null;
}

/** The frozen rows and columns: `rows` and `columns` from the view's top-left cell, as far as the sheet goes. */
function frozenAt(view: ReadonlyMap<string, string>, rows: number, columns: number): Freeze {
  const top = parseSingleCellRef(view.get("topLeftCell")?.trim() ?? "A1") ?? { row: 0, col: 0 };
  return {
    rows: rows === 0 ? 0 : Math.min(top.row + rows, EXCEL_ROWS - 1),
    columns: columns === 0 ? 0 : Math.min(top.col + columns, EXCEL_COLUMNS - 1),
  };
}

/** The frozen pane of a worksheet's first sheet view, and whether that view's pane is split without being frozen. */
function frozenPane(children: readonly ChildElement[]): Pick<MarkupLayout, "freeze" | "splitPane"> {
  const view = childElements(childNamed(children, "sheetViews")?.content ?? "").find(({ name }) => name === "sheetView");
  const pane = view === undefined ? undefined : childNamed(childElements(view.content), "pane");
  if (view === undefined || pane === undefined) return { freeze: NO_FREEZE, splitPane: false };
  if (!FROZEN_STATES.has(pane.attributes.get("state")?.trim() ?? "split")) return { freeze: NO_FREEZE, splitPane: true };
  const [rows, columns] = [splitCount(pane.attributes.get("ySplit")), splitCount(pane.attributes.get("xSplit"))];
  return { freeze: rows === null || columns === null ? NO_FREEZE : frozenAt(view.attributes, rows, columns), splitPane: false };
}

/** The layout the worksheet part `sheetXml` writes. */
export function markupLayout(sheetXml: string): MarkupLayout {
  const { children, sheetData } = worksheetMarkup(sheetXml);
  return { columns: columnSpans(children), rows: rowSpans(children, sheetData), ...frozenPane(children) };
}
