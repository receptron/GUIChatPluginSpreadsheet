// Which of a sheet's filters an opened file reads as its active filter view. A sheet opens with one view, so it is
// the sheet's own AutoFilter when it has one, else the filter of its one filtered Excel table; the filters of every
// other table on the sheet are set aside, their rows kept hidden as the file has them. Pure.

import type { AutoFilterMarkup, TableFilterMarkup } from "./xlsxAutoFilterMarkup";

/** The filter a sheet opens with: its own (`table` null) or a table's. */
export interface OpeningFilter {
  table: string | null;
  markup: AutoFilterMarkup;
}

export interface SheetFilterChoice {
  opening: OpeningFilter | null;
  /** The tables whose filter is not read because the sheet holds another filter. */
  setAside: string[];
}

/** The filter of a sheet whose own AutoFilter is `own` (null when it has none) and whose tables filter as `tables`. */
export function sheetFilterChoice(own: AutoFilterMarkup | null, tables: readonly TableFilterMarkup[]): SheetFilterChoice {
  const names = tables.map(({ table }) => table);
  if (own !== null) return { opening: { table: null, markup: own }, setAside: names };
  const [only] = tables;
  if (only === undefined || tables.length > 1) return { opening: null, setAside: names };
  return { opening: { table: only.table, markup: only.markup }, setAside: [] };
}
