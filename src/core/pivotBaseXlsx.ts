// A value field's Show Values As as an Excel pivot table part writes it (CT_DataField's showDataAs, baseField and
// baseItem), from a pivot here's showAs and base, and back. Fields and items are passed in as lookups. Pure.

import { cellIdentity } from "agentcalc/internal/functions/array-functions-math";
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

/** The baseItem for `item` among `items`: the previous / next constant, its index, or -1 when it is not there. */
function baseItemIndex(item: PivotItem, items: readonly PivotItem[]): number {
  const relative = RELATIVE_ITEMS.find(([name]) => name === item);
  if (relative !== undefined) return relative[1];
  return items.findIndex((each) => cellIdentity(each) === cellIdentity(item));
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

/** How the import names a field (by cache index) and the item at a place among a field's items (undefined when it cannot). */
export interface XlsxPartLookup {
  axisFields: readonly number[];
  nameOf: (field: number) => string;
  itemAt: (field: number, place: number) => PivotItem | undefined;
}

const SHOWN_AS_OF = new Map<string, ShowValuesAs>(SHOW_VALUES_AS.map((showAs) => [SHOW_DATA_AS[showAs], showAs]));
const NEEDS_BASE_FIELD: ReadonlySet<ShowValuesAs> = new Set(BASE_SHOW_VALUES_AS);
const NEEDS_BASE_ITEM: ReadonlySet<ShowValuesAs> = new Set(BASE_SHOW_VALUES_AS.filter((showAs) => showAs !== "runningTotalIn"));

/** The base item a data field names: `(previous)`, `(next)`, or the field's item at that place. */
function baseItemOf(data: XlsxDataFieldShown, lookup: XlsxPartLookup): PivotItem | undefined {
  const relative = RELATIVE_ITEMS.find(([, written]) => written === data.baseItem);
  return relative !== undefined ? relative[0] : lookup.itemAt(data.baseField, data.baseItem);
}

/** The value field keys (`showAs`, `baseField`, `baseItem`) a data field's Show Values As writes; null when a pivot here lacks it. */
export function shownAsKeys(data: XlsxDataFieldShown, lookup: XlsxPartLookup): Record<string, unknown> | null {
  if (data.showDataAs === NORMAL) return {};
  const showAs = SHOWN_AS_OF.get(data.showDataAs);
  if (showAs === undefined) return null;
  if (!NEEDS_BASE_FIELD.has(showAs)) return { showAs };
  if (!lookup.axisFields.includes(data.baseField)) return null;
  const baseField = lookup.nameOf(data.baseField);
  if (!NEEDS_BASE_ITEM.has(showAs)) return { showAs, baseField };
  const baseItem = baseItemOf(data, lookup);
  return baseItem === undefined || baseItem === "" ? null : { showAs, baseField, baseItem };
}
