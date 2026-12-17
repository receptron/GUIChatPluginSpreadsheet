// The markup of an .xlsx pivot table and its cache read into plain records: the cache's source and fields (with
// their shared items), and the table's location and its row, column, page and data fields. Pure: the parts' text in;
// the lists read are capped, so a hostile part costs at most their size.

import { attributesOf } from "./xlsxDataTableImport";
import { odsDateSerial } from "./odsDate";
import { elementsOf, elementsUpTo, firstElementOf } from "./xmlElements";
import { plainXmlMarkup } from "./xmlLexical";
import { decodedCharacters } from "./xmlCodedCharacters";

/** The most fields, and shared items of one field, read from a cache; the most fields one pivot axis lists. */
export const MAX_PIVOT_FIELDS = 1_000;
export const MAX_PIVOT_ITEMS = 10_000;

/** A shared item of a cache field as a source cell holds it; null for a blank or an error. */
export type PivotCacheItem = string | number | boolean | null;

export interface PivotCacheField {
  name: string;
  items: PivotCacheItem[];
  /** Whether the field is a calculated field, or grouped (dates, numbers or items), which a pivot here lacks. */
  calculated: boolean;
  grouped: boolean;
}

export interface PivotCache {
  /** The worksheet range read (`A1:D4`) and its sheet, or the table or name it reads; all empty for another source. */
  ref: string;
  sheet: string;
  name: string;
  fields: PivotCacheField[];
}

/** A pivot field's items as the table lists them: each the index of a shared item, and whether it is hidden. */
export interface PivotFieldItem {
  shared: number;
  hidden: boolean;
}

export interface PivotDataField {
  field: number;
  subtotal: string;
  showDataAs: string;
  /** The base field and item of a Show Values As that reads one, -1 when absent. */
  baseField: number;
  baseItem: number;
}

export interface PivotTablePart {
  name: string;
  location: string;
  rows: number[];
  columns: number[];
  pages: { field: number; item: number | null }[];
  data: PivotDataField[];
  items: PivotFieldItem[][];
  sortTypes: string[];
  totalsLast: boolean[];
}

// Excel's first serial past the 29 February 1900 it counts: before it, Excel's serial is one less than the day count.
const FIRST_SERIAL_AFTER_LEAP_BUG = 61;

/** A date item (`2025-01-01T00:00:00`) as the serial its source cells hold; one that is no date stays its text. */
function dateItemOf(value: string): PivotCacheItem {
  const days = odsDateSerial(value);
  if (days === null) return value;
  return days < FIRST_SERIAL_AFTER_LEAP_BUG ? days - 1 : days;
}

const CELL_ITEM_TAGS: Readonly<Record<string, (value: string) => PivotCacheItem>> = {
  s: decodedCharacters,
  n: (value) => Number(value),
  b: (value) => value === "1" || value === "true",
  d: dateItemOf,
  m: () => null,
  e: () => null,
};

const ITEM_NAME = /^<(\w+)/;

/** The first `limit` tags of `content`, read no further. */
function firstTags(content: string, limit: number): string[] {
  const tags: string[] = [];
  for (const [tag] of content.matchAll(/<\w+\b[^>]*>/g)) {
    if (tags.length >= limit) break;
    tags.push(tag);
  }
  return tags;
}

/** The shared items of a `<sharedItems>` body, in order. */
function sharedItemsOf(content: string): PivotCacheItem[] {
  return firstTags(content, MAX_PIVOT_ITEMS).map((tag) => {
    const kind = ITEM_NAME.exec(tag)?.[1] ?? "";
    return (CELL_ITEM_TAGS[kind] ?? (() => null))(attributesOf(tag.replace(ITEM_NAME, "")).get("v") ?? "");
  });
}

/** One `<cacheField>`. */
function cacheFieldOf(attributes: string, content: string): PivotCacheField {
  const read = attributesOf(attributes);
  const shared = firstElementOf(content, "sharedItems")?.content ?? "";
  const grouped = elementsOf(content, "fieldGroup").length > 0;
  return { name: decodedCharacters(read.get("name") ?? ""), items: sharedItemsOf(shared), calculated: read.has("formula"), grouped };
}

/** A pivot cache definition's source and fields. */
export function pivotCacheOf(xml: string): PivotCache {
  const markup = plainXmlMarkup(xml);
  const source = attributesOf(elementsOf(markup, "worksheetSource")[0]?.attributes ?? "");
  const fields = elementsUpTo(firstElementOf(markup, "cacheFields")?.content ?? "", "cacheField", MAX_PIVOT_FIELDS);
  return {
    ref: source.get("ref") ?? "",
    sheet: source.get("sheet") ?? "",
    name: source.get("name") ?? "",
    fields: fields.map(({ attributes, content }) => cacheFieldOf(attributes, content)),
  };
}

/** A whole number written in `value`, or null. */
const wholeOf = (value: string | undefined): number | null => (value !== undefined && /^-?\d+$/.test(value.trim()) ? Number(value) : null);

/** The `x` of each `<field>` an axis list holds; -2 is the values' own place. */
function axisOf(markup: string, list: string): number[] {
  const content = firstElementOf(markup, list)?.content ?? "";
  return elementsUpTo(content, "field", MAX_PIVOT_FIELDS).map(({ attributes }) => wholeOf(attributesOf(attributes).get("x")) ?? -1);
}

const pivotFieldsOf = (markup: string) => elementsUpTo(firstElementOf(markup, "pivotFields")?.content ?? "", "pivotField", MAX_PIVOT_FIELDS);

const listedOf = (content: string): Map<string, string>[] =>
  elementsUpTo(firstElementOf(content, "items")?.content ?? "", "item", MAX_PIVOT_ITEMS).map(({ attributes }) => attributesOf(attributes));

const isDataItem = (item: Map<string, string>): boolean => (item.get("t") ?? "data") === "data";

/** Each pivot field's listed items, the totals entries (`t="default"`, `t="sum"` …) left out; a `t="data"` item is one of its items. */
function fieldItemsOf(markup: string): PivotFieldItem[][] {
  return pivotFieldsOf(markup).map(({ content }) =>
    listedOf(content)
      .filter(isDataItem)
      .map((item) => ({ shared: wholeOf(item.get("x")) ?? -1, hidden: item.get("h") === "1" || item.get("h") === "true" })),
  );
}

/** Whether each pivot field lists its totals entries after all its items, so an item's place among its items is its place in the list. */
function totalsLastOf(markup: string): boolean[] {
  return pivotFieldsOf(markup).map(({ content }) => {
    const kinds = listedOf(content).map(isDataItem);
    const firstTotal = kinds.indexOf(false);
    return firstTotal < 0 || !kinds.slice(firstTotal).includes(true);
  });
}

/** Each pivot field's sortType: "manual" (its items' listed order, the default), "ascending" or "descending". */
const sortTypesOf = (markup: string): string[] => pivotFieldsOf(markup).map(({ attributes }) => attributesOf(attributes).get("sortType") ?? "manual");

/** A pivot table definition's name, location and fields. */
export function pivotTablePartOf(xml: string): PivotTablePart {
  const markup = plainXmlMarkup(xml);
  const root = attributesOf(elementsOf(markup, "pivotTableDefinition")[0]?.attributes ?? "");
  const pages = elementsUpTo(firstElementOf(markup, "pageFields")?.content ?? "", "pageField", MAX_PIVOT_FIELDS);
  const data = elementsUpTo(firstElementOf(markup, "dataFields")?.content ?? "", "dataField", MAX_PIVOT_FIELDS);
  return {
    name: root.get("name") ?? "",
    location: attributesOf(elementsOf(markup, "location")[0]?.attributes ?? "").get("ref") ?? "",
    rows: axisOf(markup, "rowFields"),
    columns: axisOf(markup, "colFields"),
    pages: pages.map(({ attributes }) => {
      const read = attributesOf(attributes);
      return { field: wholeOf(read.get("fld")) ?? -1, item: wholeOf(read.get("item")) };
    }),
    data: data.map(({ attributes }) => {
      const read = attributesOf(attributes);
      const [field, baseField, baseItem] = ["fld", "baseField", "baseItem"].map((name) => wholeOf(read.get(name)) ?? -1);
      return {
        field: field ?? -1,
        subtotal: read.get("subtotal") ?? "sum",
        showDataAs: read.get("showDataAs") ?? "normal",
        baseField: baseField ?? -1,
        baseItem: baseItem ?? -1,
      };
    }),
    items: fieldItemsOf(markup),
    sortTypes: sortTypesOf(markup),
    totalsLast: totalsLastOf(markup),
  };
}
