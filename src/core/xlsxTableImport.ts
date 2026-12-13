// An opened file's Excel tables: each worksheet's table parts (`xl/tables/tableN.xml`), found through the sheet's
// relationships and read as the sheet's `tables`, and which of them this workbook can keep. A table is kept when it
// has a header row, the engine takes it (tables.ts), and its header cells as opened here give the column names the
// file lists; any other is reported with why, and formulas reading it keep the values Excel saved. Pure: the
// package's parts are read through `partText`.

import { attributesOf, partName, worksheetParts } from "./xlsxDataTableImport";
import { elementsOf } from "./xmlElements";
import { plainXmlMarkup } from "./xmlLexical";
import { decodedCharacters } from "./xmlCodedCharacters";
import { workbookImport, type StoredXlsxWorkbook, type WorkbookImport } from "./xlsxWorkbook";
import { tableSetOf, type Table, type TabledSheet } from "agentcalc/internal/tables";
import type { TableSpec } from "agentcalc/internal/types";

/** One table part as the file holds it. */
export interface TablePart {
  name: string;
  range: string;
  totalsRow: boolean;
  header: boolean;
  columns: string[];
}

/** A table not kept, and why. */
interface RefusedTable {
  name: string;
  reason: string;
}

/** The file's Excel tables: those read as sheets' tables, and those not kept with why. */
export interface TablesOpened {
  read: string[];
  refused: RefusedTable[];
}

/** The tables kept, by upper-case name, each sheet's specs by sheet name, and the tables refused. */
export interface KeptTables {
  tables: ReadonlyMap<string, Table>;
  specs: ReadonlyMap<string, TableSpec[]>;
  refused: RefusedTable[];
}

const TABLE_RELATIONSHIP = /\/relationships\/table$/;

/** The part a relationship of `source` targets: relative to the source's folder, or from the package root with `/`. */
export const relatedPart = (source: string, target: string): string =>
  partName(target.startsWith("/") ? target : `/${source.slice(0, source.lastIndexOf("/") + 1)}${target}`);

/** The relationships part of `part` (`xl/worksheets/sheet1.xml` → `xl/worksheets/_rels/sheet1.xml.rels`). */
const relationshipsOf = (part: string): string => {
  const cut = part.lastIndexOf("/");
  return `${part.slice(0, cut + 1)}_rels/${part.slice(cut + 1)}.rels`;
};

/** The table one part's markup holds, or null when it names no table or range. */
export function tablePartOf(xml: string): TablePart | null {
  const [table] = elementsOf(plainXmlMarkup(xml), "table");
  const root = attributesOf(table?.attributes ?? "");
  const name = root.get("displayName") ?? root.get("name");
  const range = root.get("ref");
  if (name === undefined || range === undefined) return null;
  const columns = elementsOf(table?.content ?? "", "tableColumn").map(({ attributes }) => decodedCharacters(attributesOf(attributes).get("name") ?? ""));
  const totalsRow = Number(root.get("totalsRowCount") ?? "0") > 0;
  return { name, range, totalsRow, header: root.get("headerRowCount") !== "0", columns };
}

/** The parts `part`'s relationships of a type matching `type` target, in their order. */
export function relatedPartsOf(part: string, type: RegExp, partText: (part: string) => string): string[] {
  const relationships = elementsOf(plainXmlMarkup(partText(relationshipsOf(part))), "Relationship").map(({ attributes }) => attributesOf(attributes));
  return relationships
    .filter((relationship) => type.test(relationship.get("Type") ?? ""))
    .map((relationship) => relatedPart(part, relationship.get("Target") ?? ""));
}

/** The names of the table parts the worksheet `part`'s relationships list, in their order. */
export const tablePartNamesOfSheet = (part: string, partText: (part: string) => string): string[] => relatedPartsOf(part, TABLE_RELATIONSHIP, partText);

/** The table parts of the worksheet `part`, in the order its relationships list them. */
export function tablePartsOfSheet(part: string, partText: (part: string) => string): TablePart[] {
  return tablePartNamesOfSheet(part, partText)
    .map((table) => tablePartOf(partText(table)))
    .filter((table): table is TablePart => table !== null);
}

/** Why `table`, read from `parts` by the engine, does not match the part it came from, or null when it does. */
function mismatchOf(table: Table, part: TablePart): string | null {
  const differing = part.columns.findIndex((column, index) => table.columns[index] !== column);
  if (differing < 0 && table.columns.length === part.columns.length) return null;
  const here = table.columns[differing] ?? "";
  return `its header cell ${JSON.stringify(here)} is read here as a column other than ${JSON.stringify(part.columns[differing] ?? "")}`;
}

const asSpec = (part: TablePart): TableSpec =>
  part.totalsRow ? { name: part.name, range: part.range, totalsRow: true } : { name: part.name, range: part.range };

/** The tables of `tables` whose header cells do not give the column names their part lists, with why. */
function mismatchedTables(tables: ReadonlyMap<string, Table>, parts: readonly TablePart[]): RefusedTable[] {
  const byName = new Map(parts.map((part) => [part.name.toUpperCase(), part]));
  return [...tables.values()].flatMap((table) => {
    const part = byName.get(table.name.toUpperCase());
    const reason = part === undefined ? null : mismatchOf(table, part);
    return reason === null ? [] : [{ name: table.name, reason }];
  });
}

/** Which of each sheet's table `parts` (by sheet name) can be kept, given the sheets as opened. */
export function keptTables(sheets: readonly TabledSheet[], parts: ReadonlyMap<string, readonly TablePart[]>): KeptTables {
  const all = [...parts.values()].flat();
  const withSpecs = sheets.map((sheet) => ({ ...sheet, tables: (parts.get(sheet.name) ?? []).filter((part) => part.header).map(asSpec) }));
  const { tables, problems } = tableSetOf(withSpecs);
  const mismatched = mismatchedTables(tables, all);
  const refusedNames = new Set(mismatched.map((table) => table.name.toUpperCase()));
  const kept = new Map([...tables].filter(([key]) => !refusedNames.has(key)));
  const specs = new Map(withSpecs.map((sheet) => [sheet.name, sheet.tables.filter((spec) => kept.has(spec.name.toUpperCase()))]));
  const headerless = all.filter((part) => !part.header).map((part) => ({ name: part.name, reason: "it has no header row" }));
  const refused = [...headerless, ...problems.map(({ name, reason }) => ({ name, reason })), ...mismatched];
  return { tables: kept, specs, refused };
}

/** Each worksheet's table parts, by sheet name; sheets without any are left out. */
function tablePartsBySheet(partText: (part: string) => string): Map<string, TablePart[]> {
  const sheets = [...worksheetParts(partText("xl/workbook.xml"), partText("xl/_rels/workbook.xml.rels"))];
  return new Map(sheets.map(([name, part]): [string, TablePart[]] => [name, tablePartsOfSheet(part, partText)]).filter(([, tables]) => tables.length > 0));
}

/** `workbook` imported with the tables it can keep, each sheet given its own: the sheets are read once without
 *  tables to see their header cells, then again keeping the structured references to the tables kept. */
export function importedWithTables(workbook: StoredXlsxWorkbook, partText: (part: string) => string): WorkbookImport & { tables: TablesOpened } {
  const parts = tablePartsBySheet(partText);
  const plain = workbookImport(workbook);
  if (parts.size === 0) return { ...plain, tables: { read: [], refused: [] } };
  const kept = keptTables(plain.sheets, parts);
  const refused = new Set(kept.refused.map((table) => table.name.toUpperCase()).filter((name) => !kept.tables.has(name)));
  const imported = workbookImport(workbook, { tables: kept.tables, refused });
  const sheets = imported.sheets.map((sheet) => {
    const specs = kept.specs.get(sheet.name) ?? [];
    return specs.length === 0 ? sheet : { ...sheet, tables: specs };
  });
  return { sheets, report: imported.report, tables: { read: [...kept.tables.values()].map((table) => table.name), refused: kept.refused } };
}
