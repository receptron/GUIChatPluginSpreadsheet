// What the reply tells an agent about the filter views it saved: each sheet's views with how many data
// rows each shows, its conditions, its sort and the one the sheet opens with, its slicers and those the Excel download
// leaves out (slicerExport.ts), a kept value no row shows (a typo hides every row), and the parts that could not be
// read. The rows are counted from the texts the card shows, which `textsOf` gives for a sheet, and for a condition from its values, which `valuesOf` gives.

import { indexToColumn } from "agentcalc/internal/parser";
import { ERROR_SAMPLES } from "./listedFew";
import { readSheetViews, type FilterView, type SheetViews } from "./filterViews";
import { criterionNumber, type ConditionTest, type ViewCondition } from "./filterCondition";
import { holdsCondition, rowsHiddenByFilters } from "./filterViewRows";
import { sampleList } from "./styleProblems";
import { leftOutText, slicersLeftOut, type SheetSlicerPlan } from "./slicerExport";
import type { CellArea } from "../vue/xlsxTables";
import type { SpreadsheetSheet } from "./types";

const quoted = (text: string): string => JSON.stringify(text);

type Texts = readonly (readonly string[])[];
type Values = readonly (readonly unknown[])[];

/** A sheet's texts as the card shows them, and its calculated values where a condition reads them. */
interface SheetCells {
  texts: Texts;
  values: Values;
}

const NO_CELLS: SheetCells = { texts: [], values: [] };

const testText = ({ operator, value }: ConditionTest): string => `${operator} ${criterionNumber(value) === null ? quoted(value) : value.trim()}`;

/** `B > 20 and < 50` */
const conditionText = (col: number, { first, second }: ViewCondition): string =>
  `${indexToColumn(col)} ${testText(first)}${second === null ? "" : ` ${second.join} ${testText(second.test)}`}`;

/** The conditions of `view`'s filters, `; B > 20, C = "a*"`, or "" without one. */
function conditionsText(view: FilterView): string {
  const conditions = view.filters.flatMap(({ col, condition }) => (condition === undefined ? [] : [conditionText(col, condition)]));
  return conditions.length === 0 ? "" : `; ${conditions.join(", ")}`;
}

/** Kept values of `view` that no data row of `texts` shows: `"West": column B keeps "Wset", which no row shows`. */
function unmatchedValues(view: FilterView, texts: Texts): string[] {
  return view.filters.flatMap(({ col, shown }) => {
    const present = new Set(texts.slice(1).map((row) => row[col] ?? ""));
    return shown
      .filter((text) => !present.has(text))
      .map((text) => `${quoted(view.name)}: column ${indexToColumn(col)} keeps ${quoted(text)}, which no row shows`);
  });
}

function viewText(view: FilterView, views: SheetViews, { texts, values }: SheetCells): string {
  const total = Math.max(0, texts.length - 1);
  const shownRows = total - rowsHiddenByFilters(texts, view.filters, values).size;
  const sort = view.sort === null ? "" : `; sorted by ${indexToColumn(view.sort.col)} ${view.sort.direction}`;
  const opens = views.active === view ? "; the sheet opens with it" : "";
  return `${quoted(view.name)} (shows ${shownRows} of ${total} data rows${conditionsText(view)}${sort}${opens})`;
}

function slicerText({ slicers }: SheetViews, leftOut: SheetSlicerPlan["leftOut"]): string {
  if (slicers.length === 0) return "";
  const named = slicers.map(({ col, title }) => (title === null ? indexToColumn(col) : `${indexToColumn(col)} (${title})`));
  return `slicers on ${named.join(", ")}${leftOutText(leftOut)}`;
}

/** One sheet's sentence part, or "" when it has no views and no slicers. */
function sheetText(name: string, views: SheetViews, cells: SheetCells, leftOut: SheetSlicerPlan["leftOut"]): string {
  const parts = [views.views.map((view) => viewText(view, views, cells)).join(", "), slicerText(views, leftOut)].filter((part) => part !== "");
  return parts.length === 0 ? "" : `${quoted(name)} has ${parts.join("; ")}`;
}

const hasViews = (views: SheetViews): boolean => views.views.length > 0 || views.slicers.length > 0;

/** The cells the views of one sheet are counted over: none without a view, values only beside a condition. */
function cellsOf(views: SheetViews, texts: () => Texts, values: () => Values): SheetCells {
  if (!hasViews(views)) return NO_CELLS;
  return { texts: texts(), values: views.views.some((view) => holdsCondition(view.filters)) ? values() : [] };
}

/** The reply's sentences about every sheet's filter views and slicers, or "" when no sheet has any; `textsOf` gives a
 *  sheet's texts as the card shows them, `valuesOf` its values calculated without display formatting. */
export function filterViewNote(
  sheets: readonly SpreadsheetSheet[],
  textsOf: (index: number) => Texts,
  valuesOf: (index: number) => Values,
  spillsOf: (index: number) => readonly CellArea[],
): string {
  const read = sheets.map((sheet) => readSheetViews(sheet));
  const cellsBySheet = read.map((views, index) =>
    cellsOf(
      views,
      () => textsOf(index),
      () => valuesOf(index),
    ),
  );
  const leftOut = slicersLeftOut(sheets, spillsOf);
  const listed = sheets
    .map((sheet, index) => sheetText(sheet.name, read[index] ?? readSheetViews({}), cellsBySheet[index] ?? NO_CELLS, leftOut[index] ?? []))
    .filter((text) => text !== "");
  const problems = sheets.flatMap((sheet, index) => {
    const views = read[index]?.views ?? [];
    const unmatched = views.flatMap((view) => unmatchedValues(view, cellsBySheet[index]?.texts ?? []));
    return [...(read[index]?.problems ?? []), ...unmatched].map((problem) => `${sheet.name}: ${problem}`);
  });
  const list = listed.length === 0 ? "" : ` Filter views (the person picks one above the sheet; the data is unchanged): ${listed.join(". ")}.`;
  const found =
    problems.length === 0
      ? ""
      : ` ${problems.length} filter view or slicer part(s) to check: ${sampleList({ count: problems.length, samples: problems.slice(0, ERROR_SAMPLES) })}.`;
  return list + found;
}
