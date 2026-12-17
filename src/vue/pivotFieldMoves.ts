// A pivot's fields as Excel's PivotTable Fields pane arranges them — Filters, Columns, Rows and Values — and
// a stored `pivots` entry after a field is dragged between them, taken out, or its value function changed. A
// field is in one of Filters, Columns and Rows; a value field may repeat. A change that would leave no row
// or no value field, or that takes a value's base field off the rows and columns, is refused, as the pivot could not
// be drawn. Keys other than the areas are kept, and so are a field's date group and a value field's Show Values As
// with its base; an entry the engine cannot read has no areas. Pure.

import { isRecord } from "agentcalc/internal/guards";
import { cellIdentity } from "agentcalc/internal/functions/array-functions-math";
import { readPivotTables } from "agentcalc/internal/pivotTables";
import type { PivotBase, PivotFunction, PivotItem, ShowValuesAs } from "agentcalc/internal/pivotSpec";

export type PivotArea = "filters" | "columns" | "rows" | "values";
/** Where a dragged field comes from or goes to: an area, or the field list (out of the pivot). */
export type FieldPlace = PivotArea | "list";

export interface ValueField {
  field: string;
  function: PivotFunction;
  showAs?: ShowValuesAs;
  baseField?: string;
  baseItem?: PivotItem;
}

export interface PivotAreas {
  filters: string[];
  columns: string[];
  rows: string[];
  values: ValueField[];
}

/** A field dragged from one place to another; `index` is its place in the area it leaves. */
export interface FieldMove {
  field: string;
  from: FieldPlace;
  index: number;
  to: FieldPlace;
}

const ADDED_FUNCTION: PivotFunction = "SUM";
const AXES: readonly Exclude<PivotArea, "values">[] = ["filters", "columns", "rows"];
const NO_AREAS: PivotAreas = { filters: [], columns: [], rows: [], values: [] };

const sameField = (a: string, b: string): boolean => cellIdentity(a) === cellIdentity(b);

/** The areas a stored pivot entry fills, as the engine reads it; none when it cannot be read. */
export function pivotAreas(entry: Record<string, unknown>): PivotAreas {
  const pivot = readPivotTables([entry]).pivots[0];
  if (pivot === undefined) return NO_AREAS;
  const values = pivot.values.map((field, index) => {
    const showAs = pivot.showAs?.[index] ?? null;
    const shown = showAs === null ? {} : { showAs, ...baseKeys(pivot.bases?.[index] ?? null) };
    return { field, function: pivot.functions[index] ?? ADDED_FUNCTION, ...shown };
  });
  return { filters: pivot.filters.map((filter) => filter.field), columns: pivot.columns, rows: pivot.rows, values };
}

/** A value field's base as the stored entry writes it. */
const baseKeys = (base: PivotBase | null): Pick<ValueField, "baseField" | "baseItem"> =>
  base === null ? {} : { baseField: base.field, ...(base.item === undefined ? {} : { baseItem: base.item }) };

/** The field at `move`'s place in the area it leaves, or null when another is there now. */
function movedFrom(areas: PivotAreas, move: FieldMove): ValueField | null {
  if (move.from === "list") return { field: move.field, function: ADDED_FUNCTION };
  const there = move.from === "values" ? areas.values[move.index] : { field: areas[move.from][move.index] ?? "", function: ADDED_FUNCTION };
  return there !== undefined && sameField(there.field, move.field) ? there : null;
}

/** The areas without the field at `move`'s place. */
function withoutMoved(areas: PivotAreas, move: FieldMove): PivotAreas {
  if (move.from === "list") return areas;
  if (move.from === "values") return { ...areas, values: areas.values.filter((_, index) => index !== move.index) };
  return { ...areas, [move.from]: areas[move.from].filter((_, index) => index !== move.index) };
}

/** The areas with `moved` put at the end of `to` (keeping its function in Values), taken out of every other axis area first. */
function withPlaced(areas: PivotAreas, moved: ValueField, to: FieldPlace): PivotAreas {
  if (to === "list") return areas;
  if (to === "values") return { ...areas, values: [...areas.values, moved] };
  const cleared = Object.fromEntries(AXES.map((axis) => [axis, areas[axis].filter((name) => !sameField(name, moved.field))]));
  return { ...areas, ...cleared, [to]: [...(cleared[to] ?? []), moved.field] };
}

/** Why the areas cannot make a pivot, or null. */
function areasProblem(areas: PivotAreas): string | null {
  if (areas.rows.length === 0) return "a pivot needs at least one row field";
  if (areas.values.length === 0) return "a pivot needs at least one value field";
  const axes = [...areas.rows, ...areas.columns];
  const lost = areas.values.find((value) => value.baseField !== undefined && !axes.some((name) => sameField(name, value.baseField ?? "")));
  return lost === undefined ? null : `a value is shown against "${lost.baseField}", which must stay a row or column field`;
}

/** The stored filters for `fields`: a filter that stays keeps its entry (its items), a new one has none. */
function filterEntries(entry: Record<string, unknown>, fields: readonly string[]): unknown[] {
  const stored = Array.isArray(entry["filters"]) ? entry["filters"] : [];
  const kept = (field: string): unknown =>
    stored.find((filter) => isRecord(filter) && typeof filter["field"] === "string" && sameField(filter["field"], field));
  return fields.map((field) => kept(field) ?? { field });
}

/** The stored row or column entries for `fields`: a field written with its date group (`{field, group}`) in
 *  either axis keeps that entry, wherever it moves; any other is its name. */
function axisEntries(entry: Record<string, unknown>, fields: readonly string[]): unknown[] {
  const stored = [entry["rows"], entry["columns"]].flatMap((list) => (Array.isArray(list) ? list : []));
  const kept = (field: string): unknown => stored.find((each) => isRecord(each) && typeof each["field"] === "string" && sameField(each["field"], field));
  return fields.map((field) => kept(field) ?? field);
}

/** `entry` with `key` set to `list`, or without it when the list is empty and the entry did not have it. */
const withList = (entry: Record<string, unknown>, key: string, list: unknown[]): Record<string, unknown> => {
  if (list.length > 0 || key in entry) return { ...entry, [key]: list };
  return entry;
};

/** `entry` holding `areas`, or why it cannot. */
function withAreas(entry: Record<string, unknown>, areas: PivotAreas): Record<string, unknown> | string {
  const problem = areasProblem(areas);
  if (problem !== null) return problem;
  const placed = { ...entry, rows: axisEntries(entry, areas.rows), values: areas.values.map((value) => ({ ...value })) };
  return withList(withList(placed, "columns", axisEntries(entry, areas.columns)), "filters", filterEntries(entry, areas.filters));
}

/** The entry after `move`, or why it is refused. */
export function withFieldMoved(entry: Record<string, unknown>, move: FieldMove): Record<string, unknown> | string {
  const areas = pivotAreas(entry);
  const moved = movedFrom(areas, move);
  if (moved === null) return `"${move.field}" is no longer where it was dragged from`;
  return withAreas(entry, withPlaced(withoutMoved(areas, move), moved, move.to));
}

/** The entry with value field `index` taking `aggregation`. */
export function withValueFunction(entry: Record<string, unknown>, index: number, aggregation: PivotFunction): Record<string, unknown> | string {
  const areas = pivotAreas(entry);
  const values = areas.values.map((value, place) => (place === index ? { ...value, function: aggregation } : value));
  return withAreas(entry, { ...areas, values });
}
