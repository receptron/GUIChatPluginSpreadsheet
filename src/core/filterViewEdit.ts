// A sheet's filter views saved or deleted, as the View's view picker edits them. The written list is edited
// entry by entry, so an entry the reader cannot use stays as it was written. A view saved under a name the
// sheet already has (in any case) replaces it; deleting the view a sheet opens with also clears
// `activeFilterView`, so the workbook never names a view it lacks.

import { isRecord } from "agentcalc/internal/guards";
import { storedView, type FilterView } from "./filterViews";
import type { SpreadsheetSheet } from "./types";

const named = (entry: unknown, name: string): boolean =>
  isRecord(entry) && typeof entry["name"] === "string" && entry["name"].trim().toLowerCase() === name.trim().toLowerCase();

const writtenViews = (sheet: SpreadsheetSheet): unknown[] => (Array.isArray(sheet.filterViews) ? sheet.filterViews : []);

/** `sheets` with `view` saved on the sheet at `index`; unchanged when there is no such sheet. */
export function withViewSaved(sheets: readonly SpreadsheetSheet[], index: number, view: FilterView): SpreadsheetSheet[] {
  const sheet = sheets[index];
  if (sheet === undefined) return [...sheets];
  const written = writtenViews(sheet);
  const at = written.findIndex((entry) => named(entry, view.name));
  const filterViews = at < 0 ? [...written, storedView(view)] : written.with(at, storedView(view));
  return sheets.with(index, { ...sheet, filterViews });
}

/** `sheets` without the view named `name` on the sheet at `index`. */
export function withViewDeleted(sheets: readonly SpreadsheetSheet[], index: number, name: string): SpreadsheetSheet[] {
  const sheet = sheets[index];
  if (sheet === undefined) return [...sheets];
  const filterViews = writtenViews(sheet).filter((entry) => !named(entry, name));
  const edited: SpreadsheetSheet = { ...sheet, filterViews };
  if (typeof sheet.activeFilterView === "string" && named({ name: sheet.activeFilterView }, name)) delete edited.activeFilterView;
  return sheets.with(index, edited);
}
