// A sheet's filter views and slicers after columns of that sheet are inserted or deleted, as Excel moves an
// AutoFilter's columns: each named column moves with its cells, and a filter, sort or slicer on a deleted column
// goes with it. Rows do not move them: a view names columns only, and row 1 stays the header. An entry that
// cannot be read is kept as written, for the reply to name. Pure.

import { shiftedSpan } from "agentcalc/internal/axisShift";
import { EXCEL_COLUMNS } from "agentcalc/internal/excelGrid";
import { isRecord } from "agentcalc/internal/guards";
import { indexToColumn } from "agentcalc/internal/parser";
import type { SheetAxisChange } from "agentcalc/internal/referenceShift";
import { viewColumn } from "./filterViews";
import type { SpreadsheetSheet } from "./types";

type ColumnMove = (written: unknown) => { column: unknown } | null;

/** How a written column moves: to its new letters, null when it is deleted or pushed off the grid, as written when unreadable. */
function columnMove(change: SheetAxisChange): ColumnMove {
  return (written) => {
    const col = viewColumn(written);
    if (col === null) return { column: written };
    const span = shiftedSpan({ start: col + 1, end: col + 1 }, { kind: change.kind, at: change.at, count: change.count, last: EXCEL_COLUMNS });
    return span === null ? null : { column: indexToColumn(span.start - 1) };
  };
}

/** `entries` each moved by its `column`; an entry whose column is gone is left out, one that is not an object kept. */
function movedEntries(entries: unknown, move: ColumnMove): unknown {
  if (!Array.isArray(entries)) return entries;
  return entries.flatMap((entry) => {
    if (!isRecord(entry) || !("column" in entry)) return [entry];
    const moved = move(entry["column"]);
    return moved === null ? [] : [{ ...entry, ...moved }];
  });
}

/** One view moved: its filters by their columns, and its sort, dropped when its column is deleted. */
function movedView(view: unknown, move: ColumnMove): unknown {
  if (!isRecord(view)) return view;
  const filters = "filters" in view ? { filters: movedEntries(view["filters"], move) } : {};
  const sort = view["sort"];
  if (!isRecord(sort) || !("column" in sort)) return { ...view, ...filters };
  const moved = move(sort["column"]);
  const kept = Object.fromEntries(Object.entries(view).filter(([key]) => key !== "sort"));
  return moved === null ? { ...kept, ...filters } : { ...view, ...filters, sort: { ...sort, ...moved } };
}

/** `sheet`'s filter views and slicers after `change` to its own columns; any other change leaves the sheet as it is. */
export function withFilterViewsShifted(sheet: SpreadsheetSheet, change: SheetAxisChange): SpreadsheetSheet {
  if (change.axis !== "column" || sheet.name !== change.sheet) return sheet;
  const move = columnMove(change);
  const views =
    sheet.filterViews === undefined
      ? {}
      : { filterViews: Array.isArray(sheet.filterViews) ? sheet.filterViews.map((view) => movedView(view, move)) : sheet.filterViews };
  const slicers = sheet.slicers === undefined ? {} : { slicers: movedEntries(sheet.slicers, move) };
  return { ...sheet, ...views, ...slicers };
}
