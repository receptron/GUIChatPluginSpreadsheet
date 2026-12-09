// What the reply tells an agent about the filter views it saved: each sheet's views with how many data
// rows each shows, its sort and the one the sheet opens with, its slicers, a kept value no row shows (a
// typo hides every row), and the parts that could not be read. The rows are counted from the texts the
// card shows, which `textsOf` gives for a sheet.

import { indexToColumn } from "../engine/parser";
import { ERROR_SAMPLES } from "./calculationErrors";
import { readSheetViews, type FilterView, type SheetViews } from "./filterViews";
import { rowsHiddenByFilters } from "./filterViewRows";
import { sampleList } from "./styleProblems";
import type { SpreadsheetSheet } from "./types";

const quoted = (text: string): string => JSON.stringify(text);

/** Kept values of `view` that no data row of `texts` shows: `"West": column B keeps "Wset", which no row shows`. */
function unmatchedValues(view: FilterView, texts: readonly (readonly string[])[]): string[] {
  return view.filters.flatMap(({ col, shown }) => {
    const present = new Set(texts.slice(1).map((row) => row[col] ?? ""));
    return shown
      .filter((text) => !present.has(text))
      .map((text) => `${quoted(view.name)}: column ${indexToColumn(col)} keeps ${quoted(text)}, which no row shows`);
  });
}

function viewText(view: FilterView, views: SheetViews, texts: readonly (readonly string[])[]): string {
  const total = Math.max(0, texts.length - 1);
  const shownRows = total - rowsHiddenByFilters(texts, view.filters).size;
  const sort = view.sort === null ? "" : `; sorted by ${indexToColumn(view.sort.col)} ${view.sort.direction}`;
  const opens = views.active === view ? "; the sheet opens with it" : "";
  return `${quoted(view.name)} (shows ${shownRows} of ${total} data rows${sort}${opens})`;
}

function slicerText({ slicers }: SheetViews): string {
  if (slicers.length === 0) return "";
  const named = slicers.map(({ col, title }) => (title === null ? indexToColumn(col) : `${indexToColumn(col)} (${title})`));
  return `slicers on ${named.join(", ")}`;
}

/** One sheet's sentence part, or "" when it has no views and no slicers. */
function sheetText(name: string, views: SheetViews, texts: readonly (readonly string[])[]): string {
  const parts = [views.views.map((view) => viewText(view, views, texts)).join(", "), slicerText(views)].filter((part) => part !== "");
  return parts.length === 0 ? "" : `${quoted(name)} has ${parts.join("; ")}`;
}

const hasViews = (views: SheetViews): boolean => views.views.length > 0 || views.slicers.length > 0;

/** The reply's sentences about every sheet's filter views and slicers, or "" when no sheet has any. */
export function filterViewNote(sheets: readonly SpreadsheetSheet[], textsOf: (index: number) => readonly (readonly string[])[]): string {
  const read = sheets.map((sheet) => readSheetViews(sheet));
  const textsBySheet = read.map((views, index) => (hasViews(views) ? textsOf(index) : []));
  const listed = sheets
    .map((sheet, index) => sheetText(sheet.name, read[index] ?? readSheetViews({}), textsBySheet[index] ?? []))
    .filter((text) => text !== "");
  const problems = sheets.flatMap((sheet, index) => {
    const views = read[index]?.views ?? [];
    const unmatched = views.flatMap((view) => unmatchedValues(view, textsBySheet[index] ?? []));
    return [...(read[index]?.problems ?? []), ...unmatched].map((problem) => `${sheet.name}: ${problem}`);
  });
  const list = listed.length === 0 ? "" : ` Filter views (the person picks one above the sheet; the data is unchanged): ${listed.join(". ")}.`;
  const found =
    problems.length === 0
      ? ""
      : ` ${problems.length} filter view or slicer part(s) to check: ${sampleList({ count: problems.length, samples: problems.slice(0, ERROR_SAMPLES) })}.`;
  return list + found;
}
