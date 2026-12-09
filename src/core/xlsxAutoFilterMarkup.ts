// A worksheet's own AutoFilter as its markup writes it: the range from `<autoFilter ref>` and, for each filtered
// column, the values a `<filters>` list keeps. Only value lists have a counterpart in a filter view; any other kind
// of filter (custom, top 10, colour, icon, dynamic, date group, one kept in `extLst`) makes the filter one not read.
// Pure.

import { parseRangeBounds } from "../engine/formulaRefs";
import { attributesOf, isOn } from "./xlsxDataTableImport";
import { elementsOf, xmlElements } from "./xmlElements";
import { plainXmlMarkup } from "./xmlLexical";

/** A filtered column: its 0-based sheet column and the values it keeps, "" standing for a blank cell. */
export interface AutoFilterColumn {
  col: number;
  values: string[];
}

/** Why a sheet's AutoFilter was not read. */
export type AutoFilterProblem = "criteria" | "range" | "view";

/** A filter read: its columns and the last 0-based row of its range. */
export interface ReadAutoFilter {
  columns: AutoFilterColumn[];
  lastRow: number;
  problem: null;
}

export type AutoFilterMarkup = ReadAutoFilter | { columns: null; problem: AutoFilterProblem };

// A namespace prefix, then the local name.
const PREFIX = String.raw`(?:[^\s<>/:"'=!?]+:)?`;
const ANY_ELEMENT = String.raw`${PREFIX}[^\s<>/:"'=!?]+`;

const localName = (name: string): string => name.slice(name.indexOf(":") + 1);

/** The local names of the elements directly inside `markup`, in order. */
const childNames = (markup: string): string[] => xmlElements(markup, ANY_ELEMENT).map(({ name }) => localName(name));

/** Whether a `<filterColumn>`'s content holds a criterion: one with none (a hidden button only) filters nothing. */
const holdsCriterion = ({ content }: { content: string }): boolean => childNames(content).length > 0;

/** The values one `<filterColumn>`'s content keeps (none for an empty list), or null when it is not a value list. */
function keptValues(content: string): string[] | null {
  const children = childNames(content);
  const filters = children.length === 1 && children[0] === "filters" ? elementsOf(content, "filters")[0] : undefined;
  if (filters === undefined || childNames(filters.content).some((name) => name !== "filter")) return null;
  const values = elementsOf(filters.content, "filter").map(({ attributes }) => attributesOf(attributes).get("val") ?? "");
  return isOn(attributesOf(filters.attributes).get("blank")) ? [...values, ""] : values;
}

/** One `<filterColumn>` as a column of the sheet whose range starts at `left`; null when it cannot be read. */
function filterColumn(attributes: string, content: string, left: number, right: number): AutoFilterColumn | null {
  const colId = attributesOf(attributes).get("colId")?.trim() ?? "";
  const col = /^\d+$/.test(colId) ? left + Number(colId) : -1;
  const values = keptValues(content);
  return col < left || col > right || values === null ? null : { col, values };
}

/** The AutoFilter of `content` (an `<autoFilter>`'s) over `ref`, or null when it filters no column. */
function readAutoFilter(ref: string, content: string): AutoFilterMarkup | null {
  const bounds = parseRangeBounds(ref.includes(":") ? ref : `${ref}:${ref}`);
  const columns = elementsOf(content, "filterColumn").filter(holdsCriterion);
  if (columns.length === 0) return null;
  if (bounds === null || bounds.sheetPrefix !== "" || bounds.startRow !== 1) return { columns: null, problem: "range" };
  const read = columns.map(({ attributes, content: inner }) => filterColumn(attributes, inner, bounds.startCol, bounds.endCol));
  const kept = read.flatMap((column) => (column === null ? [] : [column]));
  if (kept.length < read.length) return { columns: null, problem: "criteria" };
  return { columns: kept, lastRow: bounds.endRow - 1, problem: null };
}

/** The content of `<worksheet>` without its `<sheetData>`, the one child too large to scan element by element. */
function worksheetChildren(sheetXml: string): string {
  const markup = plainXmlMarkup(sheetXml);
  const worksheet = xmlElements(markup, `${PREFIX}worksheet`)[0];
  const content = worksheet === undefined ? "" : markup.slice(worksheet.contentStart, worksheet.contentEnd);
  const cells = xmlElements(content, `${PREFIX}sheetData`)[0];
  return cells === undefined ? content : content.slice(0, cells.start) + content.slice(cells.end);
}

/** The worksheet's own AutoFilter (a child of <worksheet>, not one a custom view or an extension holds), or null when
 *  it has none or one filtering no column. */
export function sheetAutoFilterMarkup(sheetXml: string): AutoFilterMarkup | null {
  const children = worksheetChildren(sheetXml);
  const found = xmlElements(children, ANY_ELEMENT).find(({ name }) => localName(name) === "autoFilter");
  return found === undefined ? null : readAutoFilter(attributesOf(found.attributes).get("ref") ?? "", children.slice(found.contentStart, found.contentEnd));
}

const TABLE_PART = /^xl\/tables\/[^/]+\.xml$/i;

/** Whether a table part's own <autoFilter> filters a column (a <filterColumn> holding a criterion). */
function filtersAColumn(tableContent: string): boolean {
  const filter = elementsOf(tableContent, "autoFilter")[0];
  return filter !== undefined && elementsOf(filter.content, "filterColumn").some(holdsCriterion);
}

/** The names of the Excel tables whose own filter hides rows, from the package's `parts`; `partText` gives a part's text. */
export function filteredTables(parts: readonly string[], partText: (part: string) => string): string[] {
  return parts
    .filter((part) => TABLE_PART.test(part))
    .flatMap((part) => {
      const table = elementsOf(plainXmlMarkup(partText(part)), "table")[0];
      if (table === undefined || !filtersAColumn(table.content)) return [];
      const attributes = attributesOf(table.attributes);
      return [attributes.get("displayName") ?? attributes.get("name") ?? part];
    });
}
