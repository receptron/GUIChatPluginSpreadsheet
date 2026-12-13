// A view of the shown sheet with its rows sorted by one column. Only the order of the rendered rows
// changes: each cell keeps its id, its row number and its stored value, so clicks, highlights and the
// editor still reach the right cell. The first row is the header and stays on top.

import { isSpreadsheetErrorValue } from "agentcalc/internal/spreadsheet-errors";
import { columnHeadingIdOf } from "./sheetHeadings";

type SortDirection = "ascending" | "descending";

export interface SortState {
  col: number;
  direction: SortDirection;
}

/** A click on a column letter: ascending, then descending, then the stored order. */
export function nextSort(current: SortState | null, col: number): SortState | null {
  if (current?.col !== col) return { col, direction: "ascending" };
  return current.direction === "ascending" ? { col, direction: "descending" } : null;
}

// Excel's ascending order of kinds; empty cells go last in either direction.
const KIND_RANK = { number: 0, text: 1, logical: 2, error: 3 } as const;
type Kind = keyof typeof KIND_RANK;
const EMPTY = "empty";

const kindOf = (value: unknown): Kind | typeof EMPTY => {
  if (typeof value === "number" && !Number.isNaN(value)) return "number";
  if (typeof value === "string") return value === "" ? EMPTY : "text";
  if (typeof value === "boolean") return "logical";
  return isSpreadsheetErrorValue(value) ? "error" : EMPTY;
};

const sameKindOrder = (a: unknown, b: unknown, collator: Intl.Collator): number => {
  if (typeof a === "number" && typeof b === "number") return a - b;
  if (typeof a === "string" && typeof b === "string") return collator.compare(a, b);
  if (typeof a === "boolean" && typeof b === "boolean") return Number(a) - Number(b);
  return 0;
};

/** How `a` sorts against `b` ascending, empty cells after everything else. */
const ascendingOrder = (a: unknown, b: unknown, collator: Intl.Collator): number => {
  const kindA = kindOf(a);
  const kindB = kindOf(b);
  if (kindA === EMPTY || kindB === EMPTY) return Number(kindA === EMPTY) - Number(kindB === EMPTY);
  return KIND_RANK[kindA] - KIND_RANK[kindB] || sameKindOrder(a, b, collator);
};

/** The data rows (every row but the header) in the order the sort shows them. Rows that tie keep
 *  their stored order; empty cells go last in either direction. */
export function sortedRowOrder(values: readonly (readonly unknown[])[], { col, direction }: SortState, locale: string): number[] {
  // Excel compares text character by character, ignoring case, so "item 10" sorts before "item 9".
  const collator = new Intl.Collator(locale, { sensitivity: "base" });
  const sign = direction === "ascending" ? 1 : -1;
  const rows = values.map((_, row) => row).slice(1);
  return rows.toSorted((rowA, rowB) => {
    const a = values[rowA]?.[col];
    const b = values[rowB]?.[col];
    const emptyLast = Number(kindOf(a) === EMPTY) - Number(kindOf(b) === EMPTY);
    return emptyLast || sign * ascendingOrder(a, b, collator) || rowA - rowB;
  });
}

const BODY = /(<tbody>)([\s\S]*?)(<\/tbody>)/;
const ROW = /<tr>[\s\S]*?<\/tr>/g;

/** `html` with its body's rows, `<tr>` by `<tr>`, replaced by the ones `shownOf` keeps; unchanged without a body. */
export function withBodyRows(html: string, shownOf: (rows: string[]) => string[]): string {
  const body = BODY.exec(html);
  if (!body) return html;
  const shown = shownOf(body[2]?.match(ROW) ?? []);
  const end = body.index + body[0].length;
  return [html.slice(0, body.index), body[1], ...shown, body[3], html.slice(end)].join("");
}

/** `html`, a table rendered with sheetHeadings' rows, with the data rows put in `order`. The header
 *  row stays first; a row `order` does not name stays, after the ordered ones, in stored order. */
export function withRowOrder(html: string, order: readonly number[]): string {
  return withBodyRows(html, (rows) => {
    const named = new Set(order.filter((row) => row > 0 && row < rows.length));
    const rest = rows.map((_, row) => row).filter((row) => row > 0 && !named.has(row));
    return [0, ...named, ...rest].flatMap((row) => rows[row] ?? []);
  });
}

const SORTED_HEADING_CLASS = "ss-sorted";

/** `html` with the sorted column's letter marked with the direction, for the eye and for `aria-sort`. */
export function withSortMark(html: string, { col, direction }: SortState): string {
  const heading = `<th scope="col" id="${columnHeadingIdOf(col)}">`;
  return html.replace(
    heading,
    `<th scope="col" id="${columnHeadingIdOf(col)}" class="${SORTED_HEADING_CLASS} ss-sorted-${direction}" aria-sort="${direction}">`,
  );
}
