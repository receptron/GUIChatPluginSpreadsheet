// A sheet's `columns`, `rows` and `freeze` (sheetLayout.ts) after rows or columns are inserted or deleted: each entry's span
// moves as a reference's does (axisShift.ts), and the frozen count grows or shrinks with the frozen rows or columns. Pure.

import { shiftedSpan, type AxisChange } from "agentcalc/internal/axisShift";
import { EXCEL_COLUMNS, EXCEL_ROWS } from "agentcalc/internal/excelGrid";
import { isRecord } from "agentcalc/internal/guards";
import { indexToColumn } from "agentcalc/internal/parser";
import type { SheetAxisChange } from "agentcalc/internal/referenceShift";
import { columnSpan, rowSpan } from "./sheetLayout";
import type { SpreadsheetSheet } from "./types";

type LayoutPart = Pick<SpreadsheetSheet, "columns" | "rows" | "freeze">;

interface AxisWriting {
  key: "column" | "row";
  /** An entry's span, 0-based, as the layout reads it; null when it cannot. */
  spanOf: (written: unknown) => { first: number; last: number } | null;
  /** An index written as the layout writes it, from 1-based. */
  nameOf: (index: number) => string;
}

const COLUMNS: AxisWriting = { key: "column", spanOf: columnSpan, nameOf: (index) => indexToColumn(index - 1) };
const ROWS: AxisWriting = { key: "row", spanOf: rowSpan, nameOf: String };

const gridChange = (change: SheetAxisChange): AxisChange => ({
  kind: change.kind,
  at: change.at,
  count: change.count,
  last: change.axis === "row" ? EXCEL_ROWS : EXCEL_COLUMNS,
});

/** `entry` with its span moved by `change`, in a list; as written when unreadable or unmoved, none when its every index is deleted. */
function shiftedEntry(entry: unknown, axis: AxisWriting, change: AxisChange): unknown[] {
  const span = isRecord(entry) ? axis.spanOf(entry[axis.key]) : null;
  if (!isRecord(entry) || span === null) return [entry];
  const moved = shiftedSpan({ start: span.first + 1, end: span.last + 1 }, change);
  if (moved === null) return [];
  if (moved.start === span.first + 1 && moved.end === span.last + 1) return [entry];
  const written = moved.start === moved.end ? axis.nameOf(moved.start) : `${axis.nameOf(moved.start)}:${axis.nameOf(moved.end)}`;
  return [{ ...entry, [axis.key]: written }];
}

/** A `columns` or `rows` list after `change`; anything else as it is. */
function shiftedEntries(entries: unknown, axis: AxisWriting, change: AxisChange): unknown {
  if (!Array.isArray(entries)) return entries;
  return entries.flatMap((entry: unknown) => shiftedEntry(entry, axis, change));
}

/** How many rows or columns stay frozen when `frozen` are and `change` is made along their axis. */
export function shiftedFrozenCount(frozen: number, change: AxisChange): number {
  if (change.kind === "insert") return change.at <= frozen ? Math.min(frozen + change.count, change.last - 1) : frozen;
  const removed = Math.max(0, Math.min(frozen, change.at + change.count - 1) - change.at + 1);
  return frozen - removed;
}

const isCount = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0;

/** `freeze` after `change`; as written when it is not a count of rows and columns the change can move. */
function shiftedFreeze(freeze: unknown, change: SheetAxisChange): unknown {
  const field = change.axis === "row" ? "rows" : "columns";
  if (!isRecord(freeze) || !isCount(freeze[field])) return freeze;
  const moved = shiftedFrozenCount(freeze[field], gridChange(change));
  return moved === freeze[field] ? freeze : { ...freeze, [field]: moved };
}

/** The layout fields of `sheet` after `change` on it; a field the sheet does not have stays absent. */
export function shiftedLayout(sheet: SpreadsheetSheet, change: SheetAxisChange): LayoutPart {
  const grid = gridChange(change);
  const freeze = sheet.freeze === undefined ? {} : { freeze: shiftedFreeze(sheet.freeze, change) };
  if (change.axis === "row") return { ...(sheet.rows === undefined ? {} : { rows: shiftedEntries(sheet.rows, ROWS, grid) }), ...freeze };
  return { ...(sheet.columns === undefined ? {} : { columns: shiftedEntries(sheet.columns, COLUMNS, grid) }), ...freeze };
}
