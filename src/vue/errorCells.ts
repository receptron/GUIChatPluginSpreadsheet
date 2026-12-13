// The error cells of the rendered sheet, each with the text its tooltip shows: what the code means,
// the cell's formula, and the cell its error comes from when that is another cell. Only calculated
// error values are marked (errorPositions.ts), never text that spells an error.

import { errorOriginOf, type ErrorCell } from "../core/errorOrigins";
import { formulaIn } from "../core/workbookCells";
import { normalizeData } from "agentcalc/internal/normalizeData";
import type { ErrorPosition } from "agentcalc/internal/errorPositions";
import { indexToColumn } from "agentcalc/internal/parser";
import type { Messages } from "../lang/messages";
import { cellIdOf, TABLE_ID, type CellCoord } from "./sheetHeadings";
import { escapeHtml } from "./htmlText";

export const ERROR_CELL_CLASS = "ss-error";

// A cell's id attribute, not a heading's (`spreadsheet-table-col-B`).
const CELL_ID_ATTRIBUTE = new RegExp(`id="(${TABLE_ID}-[A-Z]+[1-9]\\d*)"`, "g");

/** An error cell and the tooltip it carries. */
export interface ErrorMark {
  coord: CellCoord;
  title: string;
}

/** The sheet being shown and its workbook, as the tooltips need them. */
export interface ErrorSheet {
  name: string;
  /** The cells as stored, in any form the engine reads (a flat row, bare values); read as the engine reads them. */
  data: unknown;
  workbookSheets: readonly string[];
  /** A formula of this sheet with the defined names it uses written in; the formula itself when absent. */
  namesWritten?: (formula: string) => string;
}

const addressOf = ({ row, col }: CellCoord): string => `${indexToColumn(col)}${row + 1}`;

/** Where another cell's error comes from, named as the reply's error note names it. */
const originText = (cell: ErrorCell, origin: ErrorCell | undefined, sheet: ErrorSheet, messages: Messages): string | null => {
  if (!origin || origin === cell) return null;
  const address = addressOf(origin);
  return messages.errorFrom(origin.sheet === sheet.name ? address : `${origin.sheet}!${address}`);
};

/** Every error cell of the sheet with its tooltip, in reading order. A spilled cell has no formula of its own, so its tooltip is the meaning alone. */
export function errorMarks(positions: readonly ErrorPosition[], sheet: ErrorSheet, messages: Messages): ErrorMark[] {
  const stored = normalizeData(sheet.data);
  const formulaCells: ErrorCell[] = positions.flatMap(({ row, col, code }) => {
    const formula = formulaIn(stored[row]?.[col]);
    return formula === null ? [] : [{ sheet: sheet.name, row, col, code, formula, reads: sheet.namesWritten?.(formula) ?? formula }];
  });
  const originOf = errorOriginOf(formulaCells, sheet.workbookSheets);
  const formulaCellAt = new Map(formulaCells.map((cell) => [addressOf(cell), cell]));
  return positions.map((position) => {
    const cell = formulaCellAt.get(addressOf(position));
    const lines = [`${position.code}: ${messages.errorMeanings[position.code]}`];
    if (cell) lines.push(cell.formula);
    const from = cell ? originText(cell, originOf.get(cell), sheet, messages) : null;
    if (from) lines.push(from);
    return { coord: { row: position.row, col: position.col }, title: lines.join("\n") };
  });
}

/** `html`, a table rendered with sheetHeadings' ids, with each marked cell given the error class and
 *  its tooltip. A mark for a cell the table does not have changes nothing. */
export function withErrorMarks(html: string, marks: readonly ErrorMark[]): string {
  if (marks.length === 0) return html;
  const titleById = new Map(marks.map(({ coord, title }) => [cellIdOf(coord), title]));
  return html.replace(CELL_ID_ATTRIBUTE, (attribute, id: string) => {
    const title = titleById.get(id);
    return title === undefined ? attribute : `${attribute} class="${ERROR_CELL_CLASS}" title="${escapeHtml(title)}"`;
  });
}
