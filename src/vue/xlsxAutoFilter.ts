// A sheet's active filter written as Excel saves a filtered sheet: an <autoFilter> over the sheet's used
// range from row 1 (the header), a <filterColumn> listing the values each filtered column keeps, and each
// row the filter hides marked hidden. Excel reopens the file with the same rows showing and the filter's
// buttons set. The sort is not written: Excel sorts by moving rows, and the View's sort is a view only.

import * as XLSX from "xlsx";
import { rowsHiddenByFilters } from "../core/filterViewRows";
import type { ViewColumnFilter } from "../core/filterViews";
import { escapeHtml } from "./htmlText";

export interface SheetAutoFilter {
  /** The filtered range, header row included, e.g. `A1:D20`. */
  ref: string;
  filters: readonly ViewColumnFilter[];
  /** 0-based rows the filter hides. */
  hiddenRows: readonly number[];
}

/** The autoFilter of a sheet showing `texts` under `filters`, or null when nothing is filtered. */
export function autoFilterOf(texts: readonly (readonly string[])[], filters: readonly ViewColumnFilter[]): SheetAutoFilter | null {
  if (filters.length === 0) return null;
  const width = Math.max(1, ...texts.map((row) => row.length), ...filters.map(({ col }) => col + 1));
  const ref = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(0, texts.length - 1), c: width - 1 } });
  return { ref, filters, hiddenRows: [...rowsHiddenByFilters(texts, filters)].toSorted((a, b) => a - b) };
}

/** `worksheet` with the autoFilter's range and its hidden rows; SheetJS writes both. */
export function withAutoFilter(worksheet: XLSX.WorkSheet, filter: SheetAutoFilter): XLSX.WorkSheet {
  const rows: XLSX.RowInfo[] = [...(worksheet["!rows"] ?? [])];
  filter.hiddenRows.forEach((row) => {
    rows[row] = { ...rows[row], hidden: true };
  });
  return { ...worksheet, "!autofilter": { ref: filter.ref }, "!rows": Array.from(rows, (row) => row ?? {}) };
}

// XML 1.0 holds no control character but tab, line feed and carriage return, nor U+FFFE and U+FFFF;
// OOXML writes each as _xHHHH_. A literal `_x0001_` is left as it is, as SheetJS leaves it in the cell, so
// Excel reads a filter value back exactly as it reads the cell it matches.
const XML_CONTROLS_ALLOWED: ReadonlySet<number> = new Set([0x09, 0x0a, 0x0d]);
const FIRST_PRINTABLE = 0x20;
const NON_CHARACTERS: ReadonlySet<number> = new Set([0xfffe, 0xffff]);
const HEX_WIDTH = 4;
const HEX = 16;

const isOutsideXml = (code: number): boolean => (code < FIRST_PRINTABLE && !XML_CONTROLS_ALLOWED.has(code)) || NON_CHARACTERS.has(code);

// An attribute value reads a literal tab, line feed or carriage return as a space, so each is a character reference.
const ATTRIBUTE_WHITESPACE: ReadonlyMap<string, string> = new Map([
  ["\t", "&#9;"],
  ["\n", "&#10;"],
  ["\r", "&#13;"],
]);

const outsideXmlEscaped = (char: string): string => {
  const code = char.codePointAt(0) ?? 0;
  return isOutsideXml(code) ? `_x${code.toString(HEX).toUpperCase().padStart(HEX_WIDTH, "0")}_` : char;
};

const xmlText = (text: string): string =>
  [...escapeHtml([...text].map(outsideXmlEscaped).join(""))].map((char) => ATTRIBUTE_WHITESPACE.get(char) ?? char).join("");

function filterColumnXml({ col, shown }: ViewColumnFilter): string {
  const blank = shown.includes("") ? ' blank="1"' : "";
  const values = shown.filter((text) => text !== "").map((text) => `<filter val="${xmlText(text)}"/>`);
  return `<filterColumn colId="${col}"><filters${blank}>${values.join("")}</filters></filterColumn>`;
}

const AUTO_FILTER = /<autoFilter ref="([^"]*)"\s*\/>/;

/** `sheetXml` with its <autoFilter> given a <filterColumn> per filter; unchanged without one. */
export function withFilterColumnsXml(sheetXml: string, filters: readonly ViewColumnFilter[]): string {
  if (filters.length === 0) return sheetXml;
  const columns = filters.toSorted((a, b) => a.col - b.col).map(filterColumnXml);
  return sheetXml.replace(AUTO_FILTER, (_, ref: string) => `<autoFilter ref="${ref}">${columns.join("")}</autoFilter>`);
}
