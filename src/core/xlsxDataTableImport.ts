// An opened file's data tables: Excel's data-table formula (`<f t="dataTable">`), which SheetJS reads as
// plain values, found in each worksheet's markup and read back as the sheet's `dataTables`, its result cells
// left blank (their format kept) for the table to fill. Pure: the package's parts are read through `partText`.

import { parseRangeBounds } from "agentcalc/internal/formulaRefs";
import { blockText } from "agentcalc/internal/dataTables";
import { isRecord } from "agentcalc/internal/guards";
import { elementsOf } from "./xmlElements";
import { declaredSheetElements } from "./declaredSheets";
import { plainXmlMarkup } from "./xmlLexical";
import { unmetered, type WorkMeter } from "agentcalc/internal/workMeter";
import type { SpreadsheetSheet, StorableCell } from "./types";

/** A data table as a sheet's `dataTables` writes it. */
export interface ImportedDataTable {
  range: string;
  rowInput?: string;
  columnInput?: string;
}

const ENTITIES: Readonly<Record<string, string>> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&apos;": "'" };

const HEX = 16;

/** A character reference's character (`&#38;`, `&#x26;`), or the reference itself when it names none. */
function referenced(entity: string, digits: string): string {
  const code = digits.startsWith("x") || digits.startsWith("X") ? Number.parseInt(digits.slice(1), HEX) : Number(digits);
  return Number.isInteger(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : entity;
}

/** `text` with XML's entity and character references replaced by what they stand for. */
export const decodedXml = (text: string): string =>
  text.replace(/&(?:amp|lt|gt|quot|apos|#(x[\da-fA-F]+|\d+));/gi, (entity, digits: string | undefined) =>
    digits === undefined ? (ENTITIES[entity] ?? entity) : referenced(entity, digits),
  );

/** An element's attributes by name, a namespace prefix of any name characters dropped (`r:id` is `id`); XML quotes a value with " or '. */
export function attributesOf(tag: string): Map<string, string> {
  const pairs = [...tag.matchAll(/([^\s=<>/"']+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map(([, name = "", doubled, single]): [string, string] => [
    name.replace(/^[^:]*:/, ""),
    decodedXml(doubled ?? single ?? ""),
  ]);
  return new Map(pairs);
}

/** A target's URI escapes (`%20`) decoded; one that does not decode is kept as written. */
function unescaped(target: string): string {
  try {
    return decodeURIComponent(target);
  } catch {
    return target;
  }
}

/** A workbook relationship's target as a part name, resolved against `xl/`: `worksheets/sheet1.xml`,
 *  `/xl/worksheets/sheet1.xml` and `../xl/worksheets/./sheet1.xml` are all `xl/worksheets/sheet1.xml`. */
export function partName(target: string): string {
  const path = unescaped(target);
  const segments = (path.startsWith("/") ? path : `xl/${path}`).split("/");
  return segments
    .reduce<string[]>((resolved, segment) => {
      if (segment === "..") resolved.pop();
      else if (segment !== "." && segment !== "") resolved.push(segment);
      return resolved;
    }, [])
    .join("/");
}

/** Each worksheet's part by sheet name, from the workbook's markup and its relationships; `meter` is told the scans' work. */
export function worksheetParts(workbookXml: string, relationshipsXml: string, meter: WorkMeter = unmetered): Map<string, string> {
  const targets = new Map(
    elementsOf(plainXmlMarkup(relationshipsXml, meter), "Relationship", meter).map(({ attributes: tag }) => {
      const attributes = attributesOf(tag);
      return [attributes.get("Id") ?? "", partName(attributes.get("Target") ?? "")];
    }),
  );
  const sheets = declaredSheetElements(plainXmlMarkup(workbookXml, meter), meter).map(({ attributes }) => attributesOf(attributes));
  return new Map(
    sheets.flatMap((sheet): [string, string][] => {
      const part = targets.get(sheet.get("id") ?? "");
      const name = sheet.get("name");
      return part === undefined || name === undefined ? [] : [[name, part]];
    }),
  );
}

/** An `xsd:boolean` attribute's value, its surrounding whitespace collapsed as the schema type says. */
export const booleanText = (value: string | undefined): string | undefined => value?.trim();

export const isOn = (value: string | undefined): boolean => ["1", "true"].includes(booleanText(value) ?? "");

/** A `ref` as a range: Excel writes one result cell without a colon. */
const asRange = (ref: string): string => (ref.includes(":") ? ref : `${ref}:${ref}`);

/** The table one `<f t="dataTable">` stands for, or null when its attributes cannot be read. */
function tableOfFormula(attributes: ReadonlyMap<string, string>): ImportedDataTable | null {
  const results = parseRangeBounds(asRange(attributes.get("ref") ?? ""));
  const first = attributes.get("r1");
  if (results === null || results.sheetPrefix !== "" || results.startRow < 2 || results.startCol < 1 || first === undefined) return null;
  const range = blockText({ top: results.startRow - 2, left: results.startCol - 1, bottom: results.endRow - 1, right: results.endCol });
  if (isOn(attributes.get("dt2D"))) {
    const second = attributes.get("r2");
    return second === undefined ? null : { range, rowInput: first, columnInput: second };
  }
  return isOn(attributes.get("dtr")) ? { range, rowInput: first } : { range, columnInput: first };
}

/** Every data table a worksheet's markup holds, in the order its cells are written; `meter` is told the scans' work. */
export function dataTablesInSheetXml(sheetXml: string, meter: WorkMeter = unmetered): ImportedDataTable[] {
  const formulas = elementsOf(plainXmlMarkup(sheetXml, meter), "f", meter)
    .map(({ attributes }) => attributesOf(attributes))
    .filter((attributes) => attributes.get("t") === "dataTable");
  return formulas.map(tableOfFormula).filter((table): table is ImportedDataTable => table !== null);
}

/** A stored cell with its value taken out, its format and style kept. */
const blanked = (cell: StorableCell): StorableCell => (isRecord(cell) ? { ...cell, v: "" } : null);

/** `data` with the result cells of each table blank. */
function withResultsBlank(data: StorableCell[][], tables: readonly ImportedDataTable[]): StorableCell[][] {
  const blocks = tables.map((table) => parseRangeBounds(table.range)).filter((bounds) => bounds !== null);
  const isResult = (row: number, col: number): boolean =>
    blocks.some((block) => row >= block.startRow && row <= block.endRow - 1 && col > block.startCol && col <= block.endCol);
  return data.map((cells, row) => cells.map((cell, col) => (isResult(row, col) ? blanked(cell) : cell)));
}

/** `sheets` with the data tables of each found in its worksheet's markup; `partText` gives a part's text ("" for none). */
export function withImportedDataTables(sheets: readonly SpreadsheetSheet[], partText: (part: string) => string): SpreadsheetSheet[] {
  const parts = worksheetParts(partText("xl/workbook.xml"), partText("xl/_rels/workbook.xml.rels"));
  return sheets.map((sheet) => {
    const part = parts.get(sheet.name);
    const tables = part === undefined ? [] : dataTablesInSheetXml(partText(part));
    return tables.length === 0 ? sheet : { ...sheet, data: withResultsBlank(sheet.data, tables), dataTables: tables };
  });
}
