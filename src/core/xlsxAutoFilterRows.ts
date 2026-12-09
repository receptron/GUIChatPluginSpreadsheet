// An opened file's AutoFilter as a filter view that shows the rows the file shows. A file keeps no record of which
// hidden rows its filter hid, and its listed values are in Excel's display form, so the view keeps, for each column,
// the texts the card shows in the rows the file shows, and every text of the column equal to a listed value ignoring
// case, as Excel matches one. A row the file shows then shows in the view; the view hides only rows the file hides.
// Pure.

import { rowsHiddenByFilters } from "./filterViewRows";
import type { ViewColumnFilter } from "./filterViews";
import type { AutoFilterColumn } from "./xlsxAutoFilterMarkup";

type Texts = readonly (readonly string[])[];

/** The texts column `col` of `texts` keeps under a filter listing `values`, in the order the rows show them. */
function keptTexts(texts: Texts, { col, values }: AutoFilterColumn, isHidden: (row: number) => boolean): string[] {
  const listed = new Set(values.map((value) => value.toLowerCase()));
  const kept = texts.slice(1).flatMap((cells, index) => {
    const text = cells[col] ?? "";
    return !isHidden(index + 1) || listed.has(text.toLowerCase()) ? [text] : [];
  });
  return [...new Set(kept)];
}

/** The view's filters for `columns` over the sheet showing `texts`, where `isHidden` says which 0-based rows the file
 *  hides, and the rows those filters hide, in order. */
export function autoFilterView(
  texts: Texts,
  columns: readonly AutoFilterColumn[],
  isHidden: (row: number) => boolean,
): { filters: ViewColumnFilter[]; hidden: number[] } {
  const filters = columns.map((column) => ({ col: column.col, shown: keptTexts(texts, column, isHidden) }));
  return { filters, hidden: [...rowsHiddenByFilters(texts, filters)].toSorted((a, b) => a - b) };
}
