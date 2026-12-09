// A sheet's saved filter views, the one it opens with, and its slicers, as the workbook writes them. Row 1
// is the header. A filter lists the texts whose rows show, as the card shows them, as Excel's autoFilter
// lists the values it keeps, and may hold a condition a row's value meets to show too (filterCondition.ts),
// as Excel's custom filter. A part that cannot be read is left out and named, so a workbook is never
// refused for its views.

import { isRecord } from "../engine/guards";
import { columnToIndex, indexToColumn } from "../engine/parser";
import { EXCEL_SHEET } from "./errorOrigins";
import type { ViewCondition } from "./filterCondition";
import { readCondition, storedCondition } from "./filterConditionReading";
import { readMerges, spansRows } from "./mergedCells";

export type ViewSortDirection = "ascending" | "descending";

export interface ViewColumnFilter {
  col: number;
  /** The texts whose rows show; a row whose text is not here is hidden, unless it meets `condition`. */
  shown: readonly string[];
  condition?: ViewCondition;
}

interface ViewSort {
  col: number;
  direction: ViewSortDirection;
}

export interface FilterView {
  name: string;
  filters: readonly ViewColumnFilter[];
  sort: ViewSort | null;
}

interface Slicer {
  col: number;
  title: string | null;
}

export interface SheetViews {
  views: FilterView[];
  /** The view the sheet opens with: its active filter. */
  active: FilterView | null;
  slicers: Slicer[];
  /** `filterViews entry 2: column "7" is not a column such as B` */
  problems: string[];
}

/** What a sheet may write its views in. */
export interface ViewFields {
  filterViews?: unknown;
  activeFilterView?: unknown;
  slicers?: unknown;
  merges?: unknown;
}

const COLUMN = /^[A-Z]{1,3}$/i;
const shown = (value: unknown): string => JSON.stringify(value) ?? "missing";

/** The 0-based column `written` names (`B`, `aa`), or null. */
export function viewColumn(written: unknown): number | null {
  if (typeof written !== "string" || !COLUMN.test(written.trim())) return null;
  const col = columnToIndex(written.trim().toUpperCase());
  return col < EXCEL_SHEET.columns ? col : null;
}

type Reading<T> = { value: T; problem: null } | { value: null; problem: string };
const read = <T>(value: T): Reading<T> => ({ value, problem: null });
const refuse = (problem: string): Reading<never> => ({ value: null, problem });

/** A filter's condition, none when it writes none. */
function readFilterCondition(written: Record<string, unknown>, col: number): Reading<ViewCondition | null> {
  if (written["condition"] === undefined) return read(null);
  const condition = readCondition(written["condition"]);
  return condition.value === null ? refuse(`column ${indexToColumn(col)}: ${condition.problem}`) : condition;
}

function readColumnFilter(written: unknown): Reading<ViewColumnFilter> {
  if (!isRecord(written)) return refuse(`filter ${shown(written)} is not { column, values }`);
  const col = viewColumn(written["column"]);
  if (col === null) return refuse(`column ${shown(written["column"])} is not a column such as B`);
  const condition = readFilterCondition(written, col);
  if (condition.problem !== null) return condition;
  // Beside a condition the texts are optional: the condition alone says which rows show.
  const values = written["values"] === undefined && condition.value !== null ? [] : written["values"];
  // A number is refused, not turned to text: the card's text for it (`1E+21`, `0.3`) is not always JavaScript's.
  if (!Array.isArray(values) || !values.every((value) => typeof value === "string"))
    return refuse(`values ${shown(values)} of column ${indexToColumn(col)} are not a list of texts`);
  return read({ col, shown: [...new Set(values)], ...(condition.value === null ? {} : { condition: condition.value }) });
}

function readSort(written: unknown): Reading<ViewSort | null> {
  if (written === undefined || written === null) return read(null);
  if (!isRecord(written)) return refuse(`sort ${shown(written)} is not { column, direction }`);
  const col = viewColumn(written["column"]);
  if (col === null) return refuse(`sort column ${shown(written["column"])} is not a column such as B`);
  const direction = written["direction"] ?? "ascending";
  if (direction !== "ascending" && direction !== "descending") return refuse(`sort direction ${shown(direction)} is not "ascending" or "descending"`);
  return read({ col, direction });
}

/** A view's filters, one per column (the last one written wins), and the problems of those left out. */
function readFilters(written: unknown): { filters: ViewColumnFilter[]; problems: string[] } {
  if (written === undefined) return { filters: [], problems: [] };
  if (!Array.isArray(written)) return { filters: [], problems: [`filters ${shown(written)} is not a list`] };
  const readings = written.map(readColumnFilter);
  const filters = new Map(readings.flatMap((reading): [number, ViewColumnFilter][] => (reading.value === null ? [] : [[reading.value.col, reading.value]])));
  return { filters: [...filters.values()], problems: readings.flatMap((reading) => (reading.problem === null ? [] : [reading.problem])) };
}

function readView(written: unknown): { view: FilterView | null; problems: string[] } {
  if (!isRecord(written)) return { view: null, problems: [`${shown(written)} is not { name, filters, sort }`] };
  const name = typeof written["name"] === "string" ? written["name"].trim() : "";
  if (name === "") return { view: null, problems: [`name ${shown(written["name"])} is not a name`] };
  const { filters, problems } = readFilters(written["filters"]);
  const sort = readSort(written["sort"]);
  const named = problems.concat(sort.problem ?? []).map((problem) => `"${name}": ${problem}`);
  return { view: { name, filters, sort: sort.value }, problems: named };
}

const sameName = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

/** The views a sheet writes, a name given twice kept the first time. */
function readViews(written: unknown): { views: FilterView[]; problems: string[] } {
  if (written === undefined) return { views: [], problems: [] };
  if (!Array.isArray(written)) return { views: [], problems: [`filterViews ${shown(written)} is not a list`] };
  const views: FilterView[] = [];
  const problems = written.flatMap((entry, index) => {
    const { view, problems: found } = readView(entry);
    const twice = view !== null && views.some((kept) => sameName(kept.name, view.name));
    if (view !== null && !twice) views.push(view);
    return [...found, ...(twice ? [`"${view.name}" names a view given before`] : [])].map((problem) => `filterViews entry ${index + 1}: ${problem}`);
  });
  return { views, problems };
}

function readSlicer(written: unknown): Reading<Slicer> {
  if (!isRecord(written)) return refuse(`${shown(written)} is not { column, title }`);
  const col = viewColumn(written["column"]);
  if (col === null) return refuse(`column ${shown(written["column"])} is not a column such as B`);
  const title = written["title"];
  if (title !== undefined && title !== null && typeof title !== "string") return refuse(`title ${shown(title)} of column ${indexToColumn(col)} is not a text`);
  return read({ col, title: typeof title === "string" && title.trim() !== "" ? title.trim() : null });
}

/** A sheet's slicers, one per column (the first one written wins). */
function readSlicers(written: unknown): { slicers: Slicer[]; problems: string[] } {
  if (written === undefined) return { slicers: [], problems: [] };
  if (!Array.isArray(written)) return { slicers: [], problems: [`slicers ${shown(written)} is not a list`] };
  const slicers: Slicer[] = [];
  const problems = written.flatMap((entry, index) => {
    const { value, problem } = readSlicer(entry);
    const twice = value !== null && slicers.some((kept) => kept.col === value.col);
    if (value !== null && !twice) slicers.push(value);
    const found = problem ?? (twice ? `column ${indexToColumn(value.col)} has a slicer already` : null);
    return found === null ? [] : [`slicers entry ${index + 1}: ${found}`];
  });
  return { slicers, problems };
}

// Filtering hides single rows, which would cut a block merged across rows, so such a sheet opens with no view, as it has no filter.
const MERGED_ROWS_PROBLEM = "the sheet has cells merged across rows, so its rows cannot be filtered or sorted and it opens with no view";

function readActive(written: unknown, views: readonly FilterView[], mergedRows: boolean): Reading<FilterView | null> {
  if (written === undefined || written === null) return read(null);
  if (mergedRows) return refuse(`activeFilterView ${shown(written)}: ${MERGED_ROWS_PROBLEM}`);
  const active = typeof written === "string" ? views.find((view) => sameName(view.name, written.trim())) : undefined;
  return active ? read(active) : refuse(`activeFilterView ${shown(written)} names no view of the sheet`);
}

/** A sheet's views, the one it opens with and its slicers, with what could not be read. */
export function readSheetViews(fields: ViewFields): SheetViews {
  const { views, problems: viewProblems } = readViews(fields.filterViews);
  const active = readActive(fields.activeFilterView, views, spansRows(readMerges(fields.merges).blocks));
  const { slicers, problems: slicerProblems } = readSlicers(fields.slicers);
  return { views, active: active.value, slicers, problems: [...viewProblems, ...(active.problem === null ? [] : [active.problem]), ...slicerProblems] };
}

/** A column's filter as the workbook writes it: its texts left out when a condition stands alone. */
function storedFilter({ col, shown: values, condition }: ViewColumnFilter): Record<string, unknown> {
  const texts = condition !== undefined && values.length === 0 ? {} : { values: [...values] };
  return { column: indexToColumn(col), ...texts, ...(condition === undefined ? {} : { condition: storedCondition(condition) }) };
}

/** A view as the workbook writes it. */
export function storedView({ name, filters, sort }: FilterView): Record<string, unknown> {
  const written: Record<string, unknown> = { name, filters: filters.map(storedFilter) };
  if (sort !== null) written["sort"] = { column: indexToColumn(sort.col), direction: sort.direction };
  return written;
}
