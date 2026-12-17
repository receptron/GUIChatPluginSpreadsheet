// One Excel pivot table, read from its definition and cache (xlsxPivotParts.ts), as a sheet's `pivots` entry
// (engine/pivotTables.ts reads it), with the area its saved values cover; or why a pivot here cannot hold it. Pure.

import { indexToColumn } from "agentcalc/internal/parser";
import { parseRange } from "./rangeValues";
import { drawnInOrder, shownAsKeys, type XlsxPartLookup } from "./pivotBaseXlsx";
import { MAX_PIVOT_ITEMS, type PivotCache, type PivotCacheItem, type PivotFieldItem, type PivotTablePart } from "./xlsxPivotParts";

/** The cells a pivot covers, 0-based and inclusive: its report filters, the blank row under them, and its table. */
export interface PivotArea {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export interface ReadPivot {
  spec: Record<string, unknown>;
  area: PivotArea;
}

// Excel's place for the values among the row or column fields, which a pivot here puts after the column fields.
const VALUES_FIELD = -2;

// Excel's data field functions (ST_DataConsolidateFunction) as a pivot here names them.
const FUNCTIONS: Readonly<Record<string, string>> = {
  sum: "SUM",
  count: "COUNTA",
  countNums: "COUNT",
  average: "AVERAGE",
  max: "MAX",
  min: "MIN",
  product: "PRODUCT",
  stdDev: "STDEV.S",
  stdDevp: "STDEV.P",
  var: "VAR.S",
  varp: "VAR.P",
};

/** Each field the pivot places, by its index in the cache. */
const fieldsUsed = (table: PivotTablePart): number[] => [
  ...table.rows,
  ...table.columns,
  ...table.pages.map((page) => page.field),
  ...table.data.map((data) => data.field),
];

/** Why a field the pivot places cannot be read here, or null. */
function fieldProblem(table: PivotTablePart, cache: PivotCache): string | null {
  const used = fieldsUsed(table).filter((index) => index !== VALUES_FIELD);
  if (used.some((index) => cache.fields[index] === undefined)) return "it places a field its cache does not hold";
  const odd = used.map((index) => cache.fields[index]).find((field) => field?.calculated === true || field?.grouped === true);
  if (odd === undefined) return null;
  return `its field ${JSON.stringify(odd.name)} is ${odd.calculated ? "calculated" : "grouped"}, which a pivot here does not hold`;
}

const nameOf = (cache: PivotCache, index: number): string => cache.fields[index]?.name ?? "";

/** The axis fields' names, the values' own place left out. */
const axisNames = (fields: readonly number[], cache: PivotCache): string[] =>
  fields.filter((index) => index !== VALUES_FIELD).map((index) => nameOf(cache, index));

/** Whether a row or column field hides items, a filter on the labels a pivot here does not draw. */
const hidesAxisItems = (table: PivotTablePart): boolean =>
  [...table.rows, ...table.columns].some((index) => (table.items[index] ?? []).some((item) => item.hidden));

/** The table's fields and items as a value's Show Values As reads them (pivotBaseXlsx.ts). */
function partLookup(table: PivotTablePart, cache: PivotCache): XlsxPartLookup {
  const named = (field: number, items: readonly PivotFieldItem[]) => itemsNamed(items, cache.fields[field]?.items ?? []);
  return {
    axisFields: [...table.rows, ...table.columns].filter((index) => index !== VALUES_FIELD),
    nameOf: (field) => nameOf(cache, field),
    itemAt: (field, place) =>
      place < 0 || table.totalsLast[field] === false ? undefined : named(field, (table.items[field] ?? []).slice(place, place + 1))?.[0],
    sharedItems: (field) => {
      const shared = cache.fields[field]?.items ?? [];
      return shared.length >= MAX_PIVOT_ITEMS ? undefined : shared.filter((item) => item !== null);
    },
    drawnInOrder: (field) => {
      const items = named(field, table.items[field] ?? []);
      return items !== undefined && drawnInOrder(table.sortTypes[field] ?? "manual", items, cache.fields[field]?.items.length ?? 0);
    },
  };
}

/** The value fields as a pivot here writes them, or why one cannot be. */
function valuesOf(table: PivotTablePart, cache: PivotCache): Record<string, unknown>[] | string {
  const lookup = partLookup(table, cache);
  const values = table.data.map((data) => ({ data, shown: shownAsKeys(data, lookup) }));
  const unknown = values.find(({ data, shown }) => FUNCTIONS[data.subtotal] === undefined || shown === null);
  if (unknown !== undefined) return `its value ${JSON.stringify(nameOf(cache, unknown.data.field))} is summarised or shown in a way a pivot here lacks`;
  return values.map(({ data, shown }) => ({ field: nameOf(cache, data.field), function: FUNCTIONS[data.subtotal], ...shown }));
}

/** The shared items `items` name, each once; undefined when one is a blank, an error or missing. */
function itemsNamed(items: readonly PivotFieldItem[], shared: readonly PivotCacheItem[]): (string | number | boolean)[] | undefined {
  const values = items.map((item) => shared[item.shared]);
  return values.every((value) => value !== undefined && value !== null) ? values.filter((value) => value !== undefined && value !== null) : undefined;
}

/** One report filter: its field, and the items it keeps (left out when it keeps every one); null when they cannot be named. */
function filterOf(page: PivotTablePart["pages"][number], table: PivotTablePart, cache: PivotCache): Record<string, unknown> | null {
  const listed = table.items[page.field] ?? [];
  const chosen = page.item === null ? listed.filter((item) => !item.hidden) : listed.slice(page.item, page.item + 1);
  const field = nameOf(cache, page.field);
  if (chosen.length === listed.length && page.item === null) return { field };
  const items = itemsNamed(chosen, cache.fields[page.field]?.items ?? []);
  return items === undefined || items.length === 0 ? null : { field, items };
}

/** The report filters, or why one cannot be written here. */
function filtersOf(table: PivotTablePart, cache: PivotCache): Record<string, unknown>[] | string {
  const filters = table.pages.map((page) => filterOf(page, table, cache));
  return filters.every((filter) => filter !== null) ? filters.filter((filter) => filter !== null) : "a report filter keeps a blank, an error or no item";
}

/** The area the pivot covers: its location, and above it a row per report filter and a blank row. */
function areaOf(location: string, filters: number): PivotArea | string {
  const range = parseRange(location);
  if (range === null || range.sheetName !== null) return "its location is no range on its sheet";
  const top = range.startRow - (filters === 0 ? 0 : filters + 1);
  if (top < 0) return "its report filters would sit above the sheet's first row";
  return { top, bottom: range.endRow, left: range.startCol, right: range.endCol };
}

/** Why the pivot cannot be read here, before its fields are named; null when it can. */
function shapeProblem(table: PivotTablePart, cache: PivotCache): string | null {
  const problem = fieldProblem(table, cache);
  if (problem !== null) return problem;
  if (axisNames(table.rows, cache).length === 0) return "it has no row field, which a pivot here needs";
  if (table.data.length === 0) return "it has no value field";
  return hidesAxisItems(table) ? "a row or column field hides items, which a pivot here does not" : null;
}

/** `table` over `cache` as a pivot reading `source`, with the area it covers; or why it cannot be. */
export function readPivot(table: PivotTablePart, cache: PivotCache, source: string): ReadPivot | string {
  const problem = shapeProblem(table, cache);
  if (problem !== null) return problem;
  const values = valuesOf(table, cache);
  const filters = filtersOf(table, cache);
  if (typeof values === "string") return values;
  if (typeof filters === "string") return filters;
  const area = areaOf(table.location, filters.length);
  if (typeof area === "string") return area;
  const columns = axisNames(table.columns, cache);
  const placed = { rows: axisNames(table.rows, cache), ...(columns.length === 0 ? {} : { columns }) };
  const at = `${indexToColumn(area.left)}${area.top + 1}`;
  return { spec: { source, at, ...placed, values, ...(filters.length === 0 ? {} : { filters }) }, area };
}
