// An opened .xlsx file's pivot tables put on its sheets as `pivots`, each sheet's saved pivot cells cleared so the
// pivot draws there; a pivot a workbook here cannot hold keeps Excel's saved values and is named with why. Pure: the
// package's parts come through `partText`.

import { readPivotTables } from "agentcalc/internal/pivotTables";
import { indexToColumn } from "agentcalc/internal/parser";
import { quotedSheetName } from "agentcalc/internal/sheetNameQuoting";
import { sheetNameMatching } from "agentcalc/internal/sheetNames";
import { parseRange } from "./rangeValues";
import { worksheetParts } from "./xlsxDataTableImport";
import { pivotCacheOf, pivotTablePartOf, type PivotCache } from "./xlsxPivotParts";
import { readPivot, type PivotArea, type ReadPivot } from "./xlsxPivotSpec";
import { relatedPartsOf, tablePartsOfSheet, type TablePart } from "./xlsxTableImport";
import type { SpreadsheetSheet } from "./types";

/** The most pivot tables a sheet takes from a file; the rest are named. */
export const MAX_XLSX_PIVOTS = 100;
// A pivot past the limit is not read at all, so the reply names it by its part.
const PAST_LIMIT = `a sheet keeps at most ${MAX_XLSX_PIVOTS} pivot tables`;

const PIVOT_TABLE_RELATIONSHIP = /\/relationships\/pivotTable$/;
const PIVOT_CACHE_RELATIONSHIP = /\/relationships\/pivotCacheDefinition$/;

export interface PivotImportReport {
  /** Whether the file held any pivot table, kept or not. */
  found: boolean;
  notKept: { sheet: string; pivot: string; reason: string }[];
}

/** A table's range as a pivot reads it: header and data, a totals row left out, on its sheet. */
function tableSource(sheet: string, table: TablePart): string {
  const range = parseRange(table.range);
  if (range === null) return "";
  const bottom = range.endRow - (table.totalsRow ? 1 : 0);
  return `${quotedSheetName(sheet)}!${indexToColumn(range.startCol)}${range.startRow + 1}:${indexToColumn(range.endCol)}${bottom + 1}`;
}

/** Each table of the file by upper-case name, as the source range a pivot over it reads. */
function tableSources(sheetParts: ReadonlyMap<string, string>, partText: (part: string) => string): Map<string, string> {
  return new Map(
    [...sheetParts].flatMap(([sheet, part]) =>
      tablePartsOfSheet(part, partText).map((table): [string, string] => [table.name.toUpperCase(), tableSource(sheet, table)]),
    ),
  );
}

/** The range a cache reads, on the sheet of `sheets` it names (without case, as Excel reads a sheet name), or its
 *  table's; "" for another source. */
function cacheSource(cache: PivotCache, sheets: readonly string[], tables: ReadonlyMap<string, string>): string {
  if (cache.ref === "") return tables.get(cache.name.toUpperCase()) ?? "";
  const sheet = sheetNameMatching(sheets, cache.sheet);
  return sheet === null ? "" : `${quotedSheetName(sheet)}!${cache.ref.replaceAll("$", "")}`;
}

/** One pivot table part of a sheet, read, or why it is not kept. */
function pivotAt(
  part: string,
  partText: (part: string) => string,
  sheets: readonly string[],
  tables: ReadonlyMap<string, string>,
): { name: string; read: ReadPivot | string } {
  const table = pivotTablePartOf(partText(part));
  const [cachePart] = relatedPartsOf(part, PIVOT_CACHE_RELATIONSHIP, partText);
  const cache = pivotCacheOf(cachePart === undefined ? "" : partText(cachePart));
  const source = cacheSource(cache, sheets, tables);
  const read = source === "" ? "its source is no range or table on an opened sheet" : readPivot(table, cache, source);
  return { name: table.name, read: typeof read === "string" ? read : engineChecked(read) };
}

/** `read` when the engine reads its spec whole; else the engine's reason. */
function engineChecked(read: ReadPivot): ReadPivot | string {
  const { problems } = readPivotTables([read.spec]);
  return problems.length === 0 ? read : (problems[0] ?? "").replace(/^pivot \d+: /, "");
}

const overlaps = (a: PivotArea, b: PivotArea): boolean => a.top <= b.bottom && b.top <= a.bottom && a.left <= b.right && b.left <= a.right;

/** `data` with the cells of `areas` emptied. */
function cleared(data: SpreadsheetSheet["data"], areas: readonly PivotArea[]): SpreadsheetSheet["data"] {
  const inArea = (row: number, col: number): boolean => areas.some((area) => row >= area.top && row <= area.bottom && col >= area.left && col <= area.right);
  return data.map((row, r) => (Array.isArray(row) ? row.map((cell, c) => (inArea(r, c) ? null : cell)) : row));
}

interface SheetPivots {
  sheet: SpreadsheetSheet;
  notKept: PivotImportReport["notKept"];
  found: number;
}

/** `sheet` with the pivots its part holds, each one overlapping a pivot kept before it, or past the limit, not kept. */
function withPivots(sheet: SpreadsheetSheet, read: readonly { name: string; read: ReadPivot | string }[]): SheetPivots {
  const kept: ReadPivot[] = [];
  const notKept = read.flatMap(({ name, read: pivot }) => {
    const reason = typeof pivot === "string" ? pivot : kept.some((other) => overlaps(other.area, pivot.area)) ? "it overlaps another pivot table" : null;
    if (reason === null && typeof pivot !== "string") kept.push(pivot);
    return reason === null ? [] : [{ sheet: sheet.name, pivot: name, reason }];
  });
  if (kept.length === 0) return { sheet, notKept, found: read.length };
  const data = cleared(
    sheet.data,
    kept.map((pivot) => pivot.area),
  );
  return { sheet: { ...sheet, data, pivots: kept.map((pivot) => pivot.spec) }, notKept, found: read.length };
}

/** `sheets` with the file's pivot tables as their `pivots`, and the pivots not kept with why. */
export function withImportedPivots(
  sheets: readonly SpreadsheetSheet[],
  partText: (part: string) => string,
): { sheets: SpreadsheetSheet[]; report: PivotImportReport } {
  const sheetParts = worksheetParts(partText("xl/workbook.xml"), partText("xl/_rels/workbook.xml.rels"));
  const tables = tableSources(sheetParts, partText);
  const names = sheets.map((sheet) => sheet.name);
  const read = sheets.map((sheet) => {
    const part = sheetParts.get(sheet.name);
    const parts = part === undefined ? [] : relatedPartsOf(part, PIVOT_TABLE_RELATIONSHIP, partText);
    const past = parts.slice(MAX_XLSX_PIVOTS).map((pivotPart) => ({ name: pivotPart, read: PAST_LIMIT }));
    return withPivots(sheet, [...parts.slice(0, MAX_XLSX_PIVOTS).map((pivotPart) => pivotAt(pivotPart, partText, names, tables)), ...past]);
  });
  const report = { found: read.some((entry) => entry.found > 0), notKept: read.flatMap((entry) => entry.notKept) };
  return { sheets: read.map((entry) => entry.sheet), report };
}
