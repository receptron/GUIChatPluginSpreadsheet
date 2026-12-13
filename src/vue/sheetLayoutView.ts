// The shown sheet drawn as its workbook lays it out: its hidden columns taken out of the table (a merged cell
// narrowed to the columns of its block that show) and each
// row at its stored height, a short one cut as Excel cuts it (hidden rows go with the filter's, filterView.ts). Only the drawing changes:
// every cell that shows keeps its id.

import { hiddenSpans, type AxisSpan } from "../core/axisSpans";
import type { MergeBlock } from "../core/mergedCells";
import { columnToIndex } from "agentcalc/internal/parser";
import { rowAttributes } from "./rowFit";
import { withBoundedCells } from "./rowBound";
import { CELL, tagAttributes } from "./cellTags";
import { cellAddressFromId, TABLE_ID } from "./sheetHeadings";

const COLUMN_HEADING = new RegExp(String.raw`<th scope="col" id="${TABLE_ID}-col-([A-Z]+)"[^>]*>[\s\S]*?</th>`, "g");
const DATA_ROW = new RegExp(String.raw`<tr>(<th scope="row" id="${TABLE_ID}-row-(\d+)"[\s\S]*?)</tr>`, "g");

const COLSPAN = /\bcolspan="([1-9]\d*)"/;

/** A drawn cell with the columns `isHidden` names taken out of it: gone when it stands in no other, its `colspan` cut to the ones left when it is merged across them. */
function fittedCell(whole: string, attributes: string, content: string, isHidden: (col: number) => boolean): string {
  const first = cellAddressFromId(tagAttributes(attributes).get("id") ?? "")?.col;
  if (first === undefined) return whole;
  const span = Number(COLSPAN.exec(attributes)?.[1] ?? 1);
  const shown = Array.from({ length: span }, (_, offset) => first + offset).filter((col) => !isHidden(col)).length;
  if (shown === 0) return "";
  return shown === span ? whole : `<td${attributes.replace(COLSPAN, `colspan="${shown}"`)}>${content}</td>`;
}

/** `html`, a table rendered with sheetHeadings' letters and numbers, without the cells and letters of the columns `isHidden` names;
 *  a merged cell stays while any column of its block shows. */
export function withoutColumns(html: string, isHidden: (col: number) => boolean): string {
  const unlessHidden = (whole: string, letters: string): string => (isHidden(columnToIndex(letters)) ? "" : whole);
  const fitted = (whole: string, attributes: string, content: string): string => fittedCell(whole, attributes, content, isHidden);
  return html.replace(CELL, fitted).replace(COLUMN_HEADING, unlessHidden);
}

/** The rows of `hidden` the card can leave out: a row that cuts a block merged across rows, with another of its rows shown, is drawn still,
 *  since taking it out would cut the block, as sorting and filtering would. */
export function rowsToLeaveOut(hidden: ReadonlySet<number>, blocks: readonly MergeBlock[]): ReadonlySet<number> {
  const cut = blocks.filter(({ top, bottom }) => top < bottom && !isWhollyIn(hidden, top, bottom));
  return new Set([...hidden].filter((row) => !cut.some(({ top, bottom }) => row >= top && row <= bottom)));
}

const isWhollyIn = (rows: ReadonlySet<number>, top: number, bottom: number): boolean =>
  Array.from({ length: bottom - top + 1 }, (_, offset) => top + offset).every((row) => rows.has(row));

/** The rows the layout's `spans` hide among those drawn: the `valueRows` the sheet calculates and any a merged block reaches past them. */
export function layoutRowsToLeaveOut(spans: readonly AxisSpan[], valueRows: number, blocks: readonly MergeBlock[]): ReadonlySet<number> {
  const drawnRows = blocks.reduce((far, { bottom }) => Math.max(far, bottom + 1), valueRows);
  const hidden = hiddenSpans(spans).flatMap(({ first, last }) => rowsFrom(first, Math.min(last, drawnRows - 1)));
  return hidden.length === 0 ? new Set() : rowsToLeaveOut(new Set(hidden), blocks);
}

const rowsFrom = (first: number, last: number): number[] => Array.from({ length: Math.max(0, last - first + 1) }, (_, offset) => first + offset);

/** `html` with each row `heightOf` gives a height drawn at that height, its cells' content bounded by it (rowFit.ts, rowBound.ts);
 *  the others as they are. */
export function withRowHeights(html: string, heightOf: (row: number) => number | undefined): string {
  return html.replace(DATA_ROW, (whole, inside: string, number: string) => {
    const px = heightOf(Number(number) - 1);
    return px === undefined ? whole : `<tr ${rowAttributes(px)}>${withBoundedCells(inside)}</tr>`;
  });
}
