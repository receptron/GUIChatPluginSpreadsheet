// An opened file's Excel table slicers read as slicers of the sheet holding the table (filterViews.ts). A worksheet's
// slicer parts give each slicer's caption, its title (none without one, as the Excel download writes an untitled slicer), and cache; the cache names a table by its id and a column of it by the
// column's id (x15:tableSlicerCache), and a cache without one filters a pivot table or an OLAP source. What the slicer selects is the
// table's own filter, read by xlsxAutoFilterImport.ts. A view's header is row 1, so a table whose header is elsewhere
// is not read. Pure: the package's parts come through `partText`.

import { indexToColumn } from "agentcalc/internal/parser";
import { readSheetViews } from "./filterViews";
import { parseRange } from "./rangeValues";
import { attributesOf, worksheetParts } from "./xlsxDataTableImport";
import { relatedPartsOf, tablePartNamesOfSheet } from "./xlsxTableImport";
import { elementsOf } from "./xmlElements";
import { plainXmlMarkup } from "./xmlLexical";
import type { SpreadsheetSheet } from "./types";

/** Why a slicer was not read: it filters another source than a table (a pivot table, OLAP data), its cache, table or column missing, its table's header not on row 1, or
 *  its column holding a slicer already. */
export type SlicerProblem = "source" | "missing" | "header" | "taken";

export interface SlicerImportReport {
  /** Slicers read, by caption (else name), with the sheet and column they filter and the name of their cache. */
  read: { slicer: string; sheet: string; column: string; cache: string }[];
  notRead: { slicer: string; problem: SlicerProblem }[];
}

/** One `<slicer>` of a slicer part: what the reply calls it (its caption, else its name), its title (its caption alone), its cache. */
interface FileSlicer {
  label: string;
  title: string;
  cache: string;
}

/** A table slicer cache's table and column ids; null for a cache of another kind. */
type CacheTarget = { tableId: string; columnId: string } | null;

/** Where a table sits: its sheet, its first row and column (0-based), whether it has a header row, its column ids. */
interface TablePlace {
  sheet: string;
  firstRow: number;
  firstCol: number;
  header: boolean;
  columnIds: string[];
}

const SLICER_RELATIONSHIP = /\/relationships\/slicer$/;
const SLICER_CACHE_RELATIONSHIP = /\/relationships\/slicerCache$/;
const WORKBOOK = "xl/workbook.xml";

/** `entry` as a list of itself, none for null. */
const present = <T>(entry: T | null): T[] => (entry === null ? [] : [entry]);

/** The slicers one slicer part holds, in order. */
function slicersOf(xml: string): FileSlicer[] {
  return elementsOf(plainXmlMarkup(xml), "slicer").map(({ attributes }) => {
    const read = attributesOf(attributes);
    const caption = read.get("caption")?.trim() ?? "";
    return { label: caption || (read.get("name") ?? ""), title: caption, cache: read.get("cache") ?? "" };
  });
}

/** One slicer cache part's name and target, or null when it names none. */
function cacheOf(xml: string): [string, CacheTarget] | null {
  const markup = plainXmlMarkup(xml);
  const [definition] = elementsOf(markup, "slicerCacheDefinition");
  const name = attributesOf(definition?.attributes ?? "").get("name");
  if (name === undefined) return null;
  const [table] = elementsOf(definition?.content ?? "", "tableSlicerCache");
  const ids = attributesOf(table?.attributes ?? "");
  const tableId = ids.get("tableId");
  const columnId = ids.get("column");
  return [name, tableId === undefined || columnId === undefined ? null : { tableId, columnId }];
}

/** The workbook's slicer caches, by name. */
const cachesOf = (partText: (part: string) => string): Map<string, CacheTarget> =>
  new Map(relatedPartsOf(WORKBOOK, SLICER_CACHE_RELATIONSHIP, partText).flatMap((part) => present(cacheOf(partText(part)))));

/** One table part's id and place on `sheet`, or null when it names no id or range. */
function tablePlaceOf(xml: string, sheet: string): [string, TablePlace] | null {
  const [table] = elementsOf(plainXmlMarkup(xml), "table");
  const root = attributesOf(table?.attributes ?? "");
  const id = root.get("id");
  const range = parseRange(root.get("ref") ?? "");
  if (id === undefined || range === null || range.sheetName !== null) return null;
  const columnIds = elementsOf(table?.content ?? "", "tableColumn").map(({ attributes }) => attributesOf(attributes).get("id") ?? "");
  return [id, { sheet, firstRow: range.startRow, firstCol: range.startCol, header: root.get("headerRowCount") !== "0", columnIds }];
}

/** Every table of the workbook, by id, from each worksheet's table parts. */
function tablesOf(sheetParts: ReadonlyMap<string, string>, partText: (part: string) => string): Map<string, TablePlace> {
  return new Map(
    [...sheetParts].flatMap(([sheet, part]) => tablePartNamesOfSheet(part, partText).flatMap((table) => present(tablePlaceOf(partText(table), sheet)))),
  );
}

/** The sheet and column `slicer` filters, or why it cannot. */
function placeOf(
  slicer: FileSlicer,
  caches: ReadonlyMap<string, CacheTarget>,
  tables: ReadonlyMap<string, TablePlace>,
): { sheet: string; col: number } | SlicerProblem {
  const cache = caches.get(slicer.cache);
  if (cache === undefined) return "missing";
  if (cache === null) return "source";
  const table = tables.get(cache.tableId);
  const index = table?.columnIds.indexOf(cache.columnId) ?? -1;
  if (table === undefined || index < 0) return "missing";
  return table.header && table.firstRow === 0 ? { sheet: table.sheet, col: table.firstCol + index } : "header";
}

/** The slicers the worksheets hold, in sheet order and each sheet's slicer parts' order. */
const fileSlicersOf = (sheetParts: ReadonlyMap<string, string>, partText: (part: string) => string): FileSlicer[] =>
  [...sheetParts.values()].flatMap((part) => relatedPartsOf(part, SLICER_RELATIONSHIP, partText).flatMap((slicers) => slicersOf(partText(slicers))));

/** `sheet` with a slicer on `col` titled `title`, or null when its column has one already. */
function withSlicer(sheet: SpreadsheetSheet, col: number, title: string): SpreadsheetSheet | null {
  if (readSheetViews(sheet).slicers.some((slicer) => slicer.col === col)) return null;
  const written: unknown[] = Array.isArray(sheet.slicers) ? sheet.slicers : [];
  const slicer = title === "" ? { column: indexToColumn(col) } : { column: indexToColumn(col), title };
  return { ...sheet, slicers: [...written, slicer] };
}

/** The sheets opened so far, and what became of the slicers placed so far. */
interface Opening {
  sheets: SpreadsheetSheet[];
  report: SlicerImportReport;
}

/** `opening` after `slicer` is placed at `place`. */
function withPlaced({ sheets, report }: Opening, slicer: FileSlicer, place: ReturnType<typeof placeOf>): Opening {
  const refused = (problem: SlicerProblem): Opening => ({ sheets, report: { ...report, notRead: [...report.notRead, { slicer: slicer.label, problem }] } });
  if (typeof place === "string") return refused(place);
  const index = sheets.findIndex((sheet) => sheet.name === place.sheet);
  const sheet = sheets[index];
  if (sheet === undefined) return refused("missing");
  const next = withSlicer(sheet, place.col, slicer.title);
  if (next === null) return refused("taken");
  const read = [...report.read, { slicer: slicer.label, sheet: next.name, column: indexToColumn(place.col), cache: slicer.cache }];
  return { sheets: sheets.map((kept, at) => (at === index ? next : kept)), report: { ...report, read } };
}

/** `sheets` with each Excel table slicer the file holds as a slicer of its table's sheet, and what was read and left
 *  out; `partText` gives a part's text. */
export function withImportedSlicers(
  sheets: readonly SpreadsheetSheet[],
  partText: (part: string) => string,
): { sheets: SpreadsheetSheet[]; report: SlicerImportReport } {
  const sheetParts = worksheetParts(plainXmlMarkup(partText(WORKBOOK)), plainXmlMarkup(partText("xl/_rels/workbook.xml.rels")));
  const caches = cachesOf(partText);
  const tables = tablesOf(sheetParts, partText);
  const start: Opening = { sheets: [...sheets], report: { read: [], notRead: [] } };
  return fileSlicersOf(sheetParts, partText).reduce((opening, slicer) => withPlaced(opening, slicer, placeOf(slicer, caches, tables)), start);
}
