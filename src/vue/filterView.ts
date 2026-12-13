// A view of the shown sheet with some rows hidden by the values of their columns, as Excel's
// AutoFilter and a Sheets filter view do. Only which rendered rows show changes: each cell keeps its
// id, its row number and its stored value. The first row is the header and always shows.

import type { ViewColumnFilter } from "../core/viewColumnFilter";
import { columnToIndex } from "agentcalc/internal/parser";
import { escapeHtml } from "./htmlText";
import { sortedRowOrder, withBodyRows } from "./sortView";

/** For each filtered column, the texts (as the card shows them) whose rows are hidden. */
export type FilterState = ReadonlyMap<number, ReadonlySet<string>>;

export const NO_FILTER: FilterState = new Map();

/** A column's hidden texts set from a saved filter's condition, which remembers that filter until the column's menu
 *  replaces the set, so the condition is what saving or downloading writes. */
export class ConditionHiddenTexts extends Set<string> {
  constructor(
    texts: Iterable<string>,
    readonly origin: ViewColumnFilter,
  ) {
    super(texts);
  }
}

const textAt = (texts: readonly (readonly string[])[], row: number, col: number): string => texts[row]?.[col] ?? "";

/** `filters` with `col` hiding `hidden`; an empty set takes the column's filter away, unless a condition set it. */
export function withColumnFilter(filters: FilterState, col: number, hidden: ReadonlySet<string>): FilterState {
  const next = new Map(filters);
  if (hidden.size === 0 && !(hidden instanceof ConditionHiddenTexts)) next.delete(col);
  else next.set(col, hidden);
  return next;
}

/** The distinct texts of `col`'s data rows, in the order an ascending sort of the column shows them;
 *  an empty cell, or a row too short to reach the column, is the empty text, listed last. */
export function columnValues(values: readonly (readonly unknown[])[], texts: readonly (readonly string[])[], col: number, locale: string): string[] {
  const order = sortedRowOrder(values, { col, direction: "ascending" }, locale);
  return [...new Set(order.map((row) => textAt(texts, row, col)))];
}

/** The data rows some filter hides: a row hides when any filtered column's text is one it hides. */
export function hiddenRowsOf(texts: readonly (readonly string[])[], filters: FilterState): Set<number> {
  if (filters.size === 0) return new Set();
  const filtered = [...filters];
  const rows = texts.map((_, row) => row).slice(1);
  return new Set(rows.filter((row) => filtered.some(([col, hidden]) => hidden.has(textAt(texts, row, col)))));
}

/** `rows` with each hidden row emptied, so a figure read over a range counts only the rows that show,
 *  as Excel's status bar does for a filtered range; the other rows keep their place. */
export const withHiddenRowsEmpty = <T>(rows: readonly (readonly T[])[], hidden: ReadonlySet<number>): (readonly T[])[] =>
  hidden.size === 0 ? [...rows] : rows.map((cells, row) => (hidden.has(row) ? [] : cells));

const ROW_NUMBER = /id="spreadsheet-table-row-(\d+)"/;

/** `html`, a table rendered with sheetHeadings' rows (sorted or not), without the rows in `hidden`.
 *  A row is known by its row number's id, so the stored row is found wherever a sort put it. */
export function withoutRows(html: string, hidden: ReadonlySet<number>): string {
  if (hidden.size === 0) return html;
  return withBodyRows(html, (rows) =>
    rows.filter((rowHtml) => {
      const number = ROW_NUMBER.exec(rowHtml)?.[1];
      return number === undefined || !hidden.has(Number(number) - 1);
    }),
  );
}

const FILTER_BUTTON_CLASS = "ss-filter-button";
const FILTERED_BUTTON_CLASS = "ss-filtered";
export const FILTER_COLUMN_ATTRIBUTE = "data-filter-col";

const COLUMN_HEADING = /(<th scope="col" id="spreadsheet-table-col-[A-Z]+"[^>]*>)([A-Z]+)<\/th>/g;

/** `html` with a filter button in every column letter, marked on the columns `filters` filters.
 *  `label` names a button for a screen reader, given the column's letters and whether it is filtered. */
export function withFilterButtons(html: string, filters: FilterState, label: (letters: string, filtered: boolean) => string): string {
  return html.replace(COLUMN_HEADING, (_, open: string, letters: string) => {
    const col = columnToIndex(letters);
    const filtered = filters.has(col);
    const classes = filtered ? `${FILTER_BUTTON_CLASS} ${FILTERED_BUTTON_CLASS}` : FILTER_BUTTON_CLASS;
    const name = escapeHtml(label(letters, filtered));
    const icon = filtered ? "filter_alt" : "filter_list";
    return `${open}${letters}<button type="button" class="${classes}" ${FILTER_COLUMN_ATTRIBUTE}="${col}" aria-haspopup="dialog" aria-label="${name}"><span class="material-icons" aria-hidden="true">${icon}</span></button></th>`;
  });
}
