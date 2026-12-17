// A value field's Show Values As as an Excel pivot table part writes it (CT_DataField's showDataAs, baseField and
// baseItem), from a pivot here's showAs and base, and back. Fields and items are passed in as lookups. Pure.

import { cellIdentity, compareForSort } from "agentcalc/internal/functions/array-functions-math";
import { MAX_PIVOT_ITEMS } from "./xlsxPivotParts";
import { BASE_SHOW_VALUES_AS, RELATIVE_BASE_ITEMS, SHOW_VALUES_AS, type PivotBase, type PivotItem, type ShowValuesAs } from "agentcalc/internal/pivotSpec";

/** The baseItem Excel writes for `(previous)` and `(next)`, past any item's index. */
export const PREVIOUS_BASE_ITEM = 1048828;
export const NEXT_BASE_ITEM = 1048829;

const NORMAL = "normal";
const NO_BASE = 0;

const SHOW_DATA_AS: Readonly<Record<ShowValuesAs, string>> = {
  percentOfGrandTotal: "percentOfTotal",
  percentOfColumnTotal: "percentOfCol",
  percentOfRowTotal: "percentOfRow",
  runningTotalIn: "runningTotal",
  differenceFrom: "difference",
  percentDifferenceFrom: "percentDiff",
};

const RELATIVE_ITEMS: readonly [string, number][] = [
  [RELATIVE_BASE_ITEMS[0], PREVIOUS_BASE_ITEM],
  [RELATIVE_BASE_ITEMS[1], NEXT_BASE_ITEM],
];

/** A data field's Show Values As as the part writes it; `showDataAs` null shows the value itself. */
export interface XlsxShownAs {
  showDataAs: string | null;
  baseField: number;
  baseItem: number;
}

/** How the export finds a field's index in the cache (-1 when absent) and the items it writes for it. */
export interface XlsxFieldLookup {
  placeOf: (field: string) => number;
  itemsOf: (place: number) => readonly PivotItem[];
}

// The engine matches a base item to the same cell first, else to a number written as text (2024 is "2024"), text without case.
const looseIdentity = (item: PivotItem): string => cellIdentity(typeof item === "number" ? String(item) : item);

/** Whether more than one of `items` matches `item` as the engine matches a base item (2024 beside "2024"). */
const isAmbiguous = (item: PivotItem, items: readonly PivotItem[]): boolean => items.filter((each) => looseIdentity(each) === looseIdentity(item)).length > 1;

/** The baseItem for `item` among `items`: the previous / next constant, its index, or -1 when it is not there or when
 *  another item matches it as loosely (2024 beside "2024"), as the engine may then take either under different keys. */
function baseItemIndex(item: PivotItem, items: readonly PivotItem[]): number {
  const relative = RELATIVE_ITEMS.find(([name]) => name === item);
  if (relative !== undefined) return relative[1];
  if (isAmbiguous(item, items)) return -1;
  return items.findIndex((each) => looseIdentity(each) === looseIdentity(item));
}

/** `showAs` and `base` as the part writes them; null when its base field or item has no index there. */
export function xlsxShownAs(showAs: ShowValuesAs | null, base: PivotBase | null, lookup: XlsxFieldLookup): XlsxShownAs | null {
  if (showAs === null) return { showDataAs: null, baseField: NO_BASE, baseItem: NO_BASE };
  const showDataAs = SHOW_DATA_AS[showAs];
  if (base === null) return { showDataAs, baseField: NO_BASE, baseItem: NO_BASE };
  const baseField = lookup.placeOf(base.field);
  if (baseField < 0) return null;
  const baseItem = base.item === undefined ? NO_BASE : baseItemIndex(base.item, lookup.itemsOf(baseField));
  return baseItem < 0 ? null : { showDataAs, baseField, baseItem };
}

/** A data field as the part holds it. */
export interface XlsxDataFieldShown {
  showDataAs: string;
  baseField: number;
  baseItem: number;
}

/** How the import names a field (by cache index), the item at a place among a field's items (undefined when it cannot),
 *  and whether a field's items run in the order the pivot here draws them. */
export interface XlsxPartLookup {
  axisFields: readonly number[];
  nameOf: (field: number) => string;
  itemAt: (field: number, place: number) => PivotItem | undefined;
  /** A field's shared items, undefined when the reading cut them short. */
  sharedItems: (field: number) => readonly PivotItem[] | undefined;
  drawnInOrder: (field: number) => boolean;
}

/** Whether a field shows its items in the order a pivot here draws them, ascending as SORT orders them: in its
 *  listed order (Excel's manual sort), every shared item listed once, none blank, and that list strictly ascending. Excel's own sorts
 *  (by label in its collation, or by a value) are not taken to match, nor is a list the reading cut short. */
export function drawnInOrder(sortType: string, listed: readonly PivotItem[], sharedCount: number): boolean {
  if (sortType !== "manual" || listed.length !== sharedCount || listed.length >= MAX_PIVOT_ITEMS) return false;
  if (listed.includes("")) return false;
  return listed.every((item, at) => at === 0 || compareForSort(listed[at - 1] ?? item, item, 1) < 0);
}

const isRelative = (item: PivotItem): boolean => RELATIVE_ITEMS.some(([name]) => name === item);

const SHOWN_AS_OF = new Map<string, ShowValuesAs>(SHOW_VALUES_AS.map((showAs) => [SHOW_DATA_AS[showAs], showAs]));
const NEEDS_BASE_FIELD: ReadonlySet<ShowValuesAs> = new Set(BASE_SHOW_VALUES_AS);
const NEEDS_BASE_ITEM: ReadonlySet<ShowValuesAs> = new Set(BASE_SHOW_VALUES_AS.filter((showAs) => showAs !== "runningTotalIn"));

/** The base item a data field names: `(previous)`, `(next)`, or the field's item at that place; undefined when a
 *  pivot here cannot name it (blank, missing, spelled as one of the relative names, or matched by another item too,
 *  or among shared items the reading cut short, where that cannot be told). */
function baseItemOf(data: XlsxDataFieldShown, lookup: XlsxPartLookup): PivotItem | undefined {
  const relative = RELATIVE_ITEMS.find(([, written]) => written === data.baseItem);
  if (relative !== undefined) return relative[0];
  const item = lookup.itemAt(data.baseField, data.baseItem);
  if (item === undefined || item === "" || isRelative(item)) return undefined;
  const shared = lookup.sharedItems(data.baseField);
  return shared === undefined || isAmbiguous(item, shared) ? undefined : item;
}

/** The value field keys (`showAs`, `baseField`, `baseItem`) a data field's Show Values As writes; null when a pivot
 *  here lacks it, or would run it along another order than the file's (a running total, or a previous / next item). */
export function shownAsKeys(data: XlsxDataFieldShown, lookup: XlsxPartLookup): Record<string, unknown> | null {
  if (data.showDataAs === NORMAL) return {};
  const showAs = SHOWN_AS_OF.get(data.showDataAs);
  if (showAs === undefined) return null;
  if (!NEEDS_BASE_FIELD.has(showAs)) return { showAs };
  if (!lookup.axisFields.includes(data.baseField)) return null;
  const baseField = lookup.nameOf(data.baseField);
  const inOrder = lookup.drawnInOrder(data.baseField);
  if (!NEEDS_BASE_ITEM.has(showAs)) return inOrder ? { showAs, baseField } : null;
  const baseItem = baseItemOf(data, lookup);
  if (baseItem === undefined || (isRelative(baseItem) && !inOrder)) return null;
  return { showAs, baseField, baseItem };
}
