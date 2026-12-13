// A worksheet's own AutoFilter as its markup writes it: the range from `<autoFilter ref>` and, for each filtered
// column, the values a `<filters>` list keeps or the condition a `<customFilters>` sets (xlsxCustomFilters.ts). Only
// these have a counterpart in a filter view; any other kind of filter (top 10, colour, icon, dynamic, date group, one
// kept in `extLst`) makes the filter one not read. An Excel table's own filter, in its table part, has the same markup.
// Pure.

import { parseRangeBounds } from "agentcalc/internal/formulaRefs";
import type { ViewCondition } from "./filterCondition";
import { customFiltersCondition } from "./xlsxCustomFilters";
import { attributesOf, isOn } from "./xlsxDataTableImport";
import { decodedCharacters } from "./xmlCodedCharacters";
import { elementsOf, xmlElements } from "./xmlElements";
import { plainXmlMarkup } from "./xmlLexical";

/** A filtered column: its 0-based sheet column and the values it keeps, "" standing for a blank cell, or the condition its
 *  rows meet, with no value. */
export interface AutoFilterColumn {
  col: number;
  values: string[];
  condition?: ViewCondition;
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
  const values = elementsOf(filters.content, "filter").map(({ attributes }) => decodedCharacters(attributesOf(attributes).get("val") ?? ""));
  return isOn(attributesOf(filters.attributes).get("blank")) ? [...values, ""] : values;
}

/** The condition one `<filterColumn>`'s content sets, or null when it is not a custom filter that can be read. */
function customCondition(content: string): ViewCondition | null {
  const children = childNames(content);
  const custom = children.length === 1 && children[0] === "customFilters" ? elementsOf(content, "customFilters")[0] : undefined;
  if (custom === undefined || childNames(custom.content).some((name) => name !== "customFilter")) return null;
  return customFiltersCondition(custom.attributes, elementsOf(custom.content, "customFilter"));
}

/** What one `<filterColumn>`'s content keeps: a value list or a condition; null when it is neither. */
function keptBy(content: string): Pick<AutoFilterColumn, "values" | "condition"> | null {
  const values = keptValues(content);
  if (values !== null) return { values };
  const condition = customCondition(content);
  return condition === null ? null : { values: [], condition };
}

/** One `<filterColumn>` as a column of the sheet whose range starts at `left`; null when it cannot be read. */
function filterColumn(attributes: string, content: string, left: number, right: number): AutoFilterColumn | null {
  const colId = attributesOf(attributes).get("colId")?.trim() ?? "";
  const col = /^\d+$/.test(colId) ? left + Number(colId) : -1;
  const kept = keptBy(content);
  return col < left || col > right || kept === null ? null : { col, ...kept };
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

/** An Excel table's own filter: the table's name and its `<autoFilter>` as read for a sheet. */
export interface TableFilterMarkup {
  table: string;
  markup: AutoFilterMarkup;
}

/** The filter of the table one part's markup holds, named by `displayName`, `name`, else `part`; null when the part
 *  holds no table or the table's filter filters no column. */
export function tableAutoFilterMarkup(tableXml: string, part: string): TableFilterMarkup | null {
  const table = elementsOf(plainXmlMarkup(tableXml), "table")[0];
  const filter = table === undefined ? undefined : elementsOf(table.content, "autoFilter")[0];
  const markup = filter === undefined ? null : readAutoFilter(attributesOf(filter.attributes).get("ref") ?? "", filter.content);
  if (table === undefined || markup === null) return null;
  const attributes = attributesOf(table.attributes);
  return { table: attributes.get("displayName") ?? attributes.get("name") ?? part, markup };
}
