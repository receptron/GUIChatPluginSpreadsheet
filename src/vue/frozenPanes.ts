// The rows and columns a sheet freezes, pinned in the drawn table: each cell of the top rows sticks
// below the column letters and the frozen rows above it, each cell of the left columns beside the row
// numbers and the frozen columns before it. The offsets are measured after each drawing, so they follow
// the widths and heights the table has. The first row stays in view whatever the sheet freezes.

import { cellAddressFromId, columnFromHeadingId } from "./sheetHeadings";
import type { Freeze } from "../core/sheetLayout";

export const PINNED_ROW_CLASS = "ss-pinned-row";
export const PINNED_COLUMN_CLASS = "ss-pinned-col";
// Drawing order: a cell pinned to the left only, to the top only, or both; the row numbers and letters above them.
const COLUMN_LAYER = 1;
const ROW_LAYER = 2;
const CORNER_LAYER = 3;
const ROW_NUMBER_LAYER = 5;
const COLUMN_LETTER_LAYER = 6;

/** How many drawn places, from the first, stay in view: as many as the drawn `indexes` below `frozen`, wherever a sort drew them, as Excel keeps its top rows when a sheet is sorted. */
export const frozenCount = (indexes: readonly number[], frozen: number): number => indexes.filter((index) => index < frozen).length;

/** Where each of `sizes` sticks: after `start` and the sizes before it. */
export const stickyOffsets = (sizes: readonly number[], start: number): number[] =>
  sizes.map((_, index) => sizes.slice(0, index).reduce((sum, size) => sum + size, start));

/** The left offset of a cell stored at column `col`, among the frozen columns' offsets `lefts`: a merged cell whose own column is hidden
 *  is drawn under the first column of its block that shows, the first frozen column after `col`, so it sticks there. */
export function pinnedLeft(lefts: ReadonlyMap<number, number>, col: number): number | undefined {
  const own = lefts.get(col);
  if (own !== undefined) return own;
  const after = [...lefts.keys()].filter((frozen) => frozen > col);
  return after.length === 0 ? undefined : lefts.get(Math.min(...after));
}

/** The drawing layer of a cell pinned to the top, to the left, both, or neither (0). */
export const pinnedLayer = (top: boolean, left: boolean): number => (top && left ? CORNER_LAYER : top ? ROW_LAYER : left ? COLUMN_LAYER : 0);

interface Pins {
  tops: number[];
  lefts: ReadonlyMap<number, number>;
}

function pinElement(element: HTMLElement, top: number | undefined, left: number | undefined, layer: number): void {
  if (top === undefined && left === undefined) return;
  element.style.position = "sticky";
  if (top !== undefined) element.style.top = `${top}px`;
  if (left !== undefined) element.style.left = `${left}px`;
  element.style.zIndex = String(layer);
  element.classList.toggle(PINNED_ROW_CLASS, top !== undefined);
  element.classList.toggle(PINNED_COLUMN_CLASS, left !== undefined);
}

function pinRow(row: Element, top: number | undefined, lefts: ReadonlyMap<number, number>): void {
  [...row.children].forEach((cell) => {
    if (!(cell instanceof HTMLElement)) return;
    if (cell.tagName === "TH") return pinElement(cell, top, undefined, ROW_NUMBER_LAYER);
    const col = cellAddressFromId(cell.id)?.col;
    const left = col === undefined ? undefined : pinnedLeft(lefts, col);
    pinElement(cell, top, left, pinnedLayer(top !== undefined, left !== undefined));
  });
}

/** The offsets the frozen rows and columns of `table` stick at, measured as drawn. */
function measuredPins(table: HTMLTableElement, rows: Element[], letters: HTMLElement[], freeze: Freeze): Pins {
  const rowNumbers = rows.map((row) => Number(/(\d+)$/.exec(row.querySelector("th")?.id ?? "")?.[1] ?? 0) - 1);
  const columns = letters.map((letter) => columnFromHeadingId(letter.id) ?? -1);
  const rowCount = Math.max(rows.length === 0 ? 0 : 1, frozenCount(rowNumbers, freeze.rows));
  const columnCount = frozenCount(columns, freeze.columns);
  const head = table.querySelector("thead")?.getBoundingClientRect().height ?? 0;
  const corner = table.querySelector("th.ss-corner")?.getBoundingClientRect().width ?? 0;
  const tops = stickyOffsets(
    rows.slice(0, rowCount).map((row) => row.getBoundingClientRect().height),
    head,
  );
  const lefts = stickyOffsets(
    letters.slice(0, columnCount).map((letter) => letter.getBoundingClientRect().width),
    corner,
  );
  return { tops, lefts: new Map(columns.slice(0, columnCount).map((col, index) => [col, lefts[index] ?? corner])) };
}

/** What a pinned cell needs to be let go: its inline style and its classes. */
export interface PinnedCell {
  style: { removeProperty: (property: string) => string };
  classList: { remove: (...tokens: string[]) => void };
}

const PIN_PROPERTIES = ["position", "top", "left", "z-index"];
const PINNED_SELECTOR = `.${PINNED_ROW_CLASS}, .${PINNED_COLUMN_CLASS}`;

/** Lets `cells` go, so a freeze that shrinks or goes leaves no pin behind it. */
export function unpinCells(cells: Iterable<PinnedCell>): void {
  [...cells].forEach((cell) => {
    PIN_PROPERTIES.forEach((property) => cell.style.removeProperty(property));
    cell.classList.remove(PINNED_ROW_CLASS, PINNED_COLUMN_CLASS);
  });
}

/** Pins the rows and columns `freeze` names in the table drawn in `container`, after letting go the ones pinned before; nothing beyond the first row when it freezes none. */
export function pinFrozenPanes(container: HTMLElement | null, freeze: Freeze): void {
  const table = container?.querySelector("table");
  if (!table) return;
  unpinCells(table.querySelectorAll<HTMLElement>(PINNED_SELECTOR));
  if (freeze.rows <= 1 && freeze.columns === 0) return;
  const rows = [...table.querySelectorAll("tbody > tr")];
  const letters = [...table.querySelectorAll<HTMLElement>("thead th[id]")];
  const { tops, lefts } = measuredPins(table, rows, letters, freeze);
  letters.forEach((letter) => {
    const col = columnFromHeadingId(letter.id);
    pinElement(letter, undefined, col === null ? undefined : lefts.get(col), COLUMN_LETTER_LAYER);
  });
  rows.forEach((row, index) => pinRow(row, tops[index], lefts));
}
