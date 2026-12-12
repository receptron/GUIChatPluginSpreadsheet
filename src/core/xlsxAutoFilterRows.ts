// An opened file's AutoFilter as a filter view that shows the rows the file shows. A file keeps no record of which
// hidden rows its filter hid, and its listed values are in Excel's display form, so the view keeps, for each column,
// the texts the card shows in the rows the file shows, and every text of the column equal to a listed value ignoring
// case, as Excel matches one. A custom filter keeps its condition, beside the texts of the rows the file shows that do
// not meet it (the rows below the filter's range, which it leaves alone). A row the file shows then shows in the view;
// the view hides only rows the file hides. Pure.

import { meetsCondition } from "./filterCondition";
import { rowsHiddenByFilters } from "./filterViewRows";
import type { ViewColumnFilter } from "./viewColumnFilter";
import type { AutoFilterColumn } from "./xlsxAutoFilterMarkup";

type Texts = readonly (readonly string[])[];
type Values = readonly (readonly unknown[])[];

/** The texts column `col` of `texts` keeps under `column`, in the order the rows show them. */
function keptTexts(texts: Texts, values: Values, { col, values: listed, condition }: AutoFilterColumn, isHidden: (row: number) => boolean): string[] {
  const matched = new Set(listed.map((value) => value.toLowerCase()));
  const kept = texts.slice(1).flatMap((cells, index) => {
    const text = cells[col] ?? "";
    if (condition !== undefined) return isHidden(index + 1) || meetsCondition(condition, values[index + 1]?.[col]) ? [] : [text];
    return !isHidden(index + 1) || matched.has(text.toLowerCase()) ? [text] : [];
  });
  return [...new Set(kept)];
}

const viewFilter = (texts: Texts, values: Values, column: AutoFilterColumn, isHidden: (row: number) => boolean): ViewColumnFilter => {
  const shown = keptTexts(texts, values, column, isHidden);
  return column.condition === undefined ? { col: column.col, shown } : { col: column.col, shown, condition: column.condition };
};

/** The view's filters for `columns` over the sheet showing `texts`, whose values calculated without display formatting
 *  are `values`, where `isHidden` says which 0-based rows the file hides, and the rows those filters hide, in order. */
export function autoFilterView(
  texts: Texts,
  values: Values,
  columns: readonly AutoFilterColumn[],
  isHidden: (row: number) => boolean,
): { filters: ViewColumnFilter[]; hidden: number[] } {
  const filters = columns.map((column) => viewFilter(texts, values, column, isHidden));
  return { filters, hidden: [...rowsHiddenByFilters(texts, filters, values)].toSorted((a, b) => a - b) };
}
