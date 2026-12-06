// A selected range as the tab-separated text Sheets and Excel paste as cells: one line per row, cells
// split by tabs, each cell's text as the card shows it.

import * as XLSX from "xlsx";
import type { CellRange } from "./selection";

const NEEDS_QUOTES = /[\t\n\r"]/;

/** One cell of the text: wrapped in quotes, its own quotes doubled, when it holds a tab, a line break
 *  or a quote, which is how a paste keeps it one cell. */
export const tsvField = (text: string): string => (NEEDS_QUOTES.test(text) ? `"${text.replaceAll('"', '""')}"` : text);

const spanOf = (first: number, last: number): number[] => Array.from({ length: last - first + 1 }, (_, offset) => first + offset);

/** The range of `texts` as tab-separated lines; a cell past the data is empty, so the block keeps its shape.
 *  Rows in `hidden` are left out, as Excel copies only the rows a filter shows. */
export const rangeAsTsv = (texts: readonly (readonly string[])[], range: CellRange, hidden: ReadonlySet<number> = new Set()): string =>
  spanOf(range.top, range.bottom)
    .filter((row) => !hidden.has(row))
    .map((row) =>
      spanOf(range.left, range.right)
        .map((col) => tsvField(texts[row]?.[col] ?? ""))
        .join("\t"),
    )
    .join("\n");

/** The text the rendered table shows for each calculated cell. The table is drawn by SheetJS from
 *  these same values, so its own formatter gives the same text. */
export function displayTexts(calculated: readonly (readonly unknown[])[]): string[][] {
  const sheet = XLSX.utils.aoa_to_sheet(calculated.map((cells) => [...cells]));
  return calculated.map((cells, row) =>
    cells.map((_, col) => {
      const cell = sheet[XLSX.utils.encode_cell({ r: row, c: col })];
      return cell ? XLSX.utils.format_cell(cell) : "";
    }),
  );
}

/** Whether a copy is the table's to answer: not from a text field, and not while the person has
 *  selected text somewhere on the page, which is what they mean to copy then. */
export const copyIsTables = (fromTextField: boolean, selectedPageText: string): boolean => !fromTextField && selectedPageText === "";
