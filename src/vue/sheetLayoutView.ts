// The shown sheet drawn as its workbook lays it out: its hidden columns taken out of the table and each
// row at its stored height (hidden rows go with the filter's, filterView.ts). Only the drawing changes:
// every cell that shows keeps its id.

import { columnToIndex } from "../engine/parser";
import { TABLE_ID } from "./sheetHeadings";

const DATA_CELL = new RegExp(String.raw`<td\b[^>]*\bid="${TABLE_ID}-([A-Z]+)[1-9]\d*"[^>]*>[\s\S]*?</td>`, "g");
const COLUMN_HEADING = new RegExp(String.raw`<th scope="col" id="${TABLE_ID}-col-([A-Z]+)"[^>]*>[\s\S]*?</th>`, "g");
const ROW_START = new RegExp(String.raw`<tr>(<th scope="row" id="${TABLE_ID}-row-(\d+)")`, "g");

/** `html`, a table rendered with sheetHeadings' letters and numbers, without the cells and letters of the columns `isHidden` names. */
export function withoutColumns(html: string, isHidden: (col: number) => boolean): string {
  const unlessHidden = (whole: string, letters: string): string => (isHidden(columnToIndex(letters)) ? "" : whole);
  return html.replace(DATA_CELL, unlessHidden).replace(COLUMN_HEADING, unlessHidden);
}

/** `html` with each row `heightOf` gives a height drawn at least that tall; the others as they are. */
export function withRowHeights(html: string, heightOf: (row: number) => number | undefined): string {
  return html.replace(ROW_START, (whole, head: string, number: string) => {
    const px = heightOf(Number(number) - 1);
    return px === undefined ? whole : `<tr style="height:${px}px">${head}`;
  });
}
