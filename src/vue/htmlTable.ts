// The one table of an HTML fragment, as Excel and Google Sheets put a copied range on the clipboard: each cell's
// attributes and shown text, placed on a grid where a merged cell (`colspan` / `rowspan`) takes its top-left place.
// A fragment holding anything else to show — text outside the table, a second or nested table — is no table. Pure.

import { unmetered, type WorkMeter } from "agentcalc/internal/workMeter";
import { htmlTokenizer, htmlTokens } from "./htmlTokens";

const ATTRIBUTE = /([^\s=/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
// Where a style block ends: style text is raw, so the first end tag ends it, wherever it stands.
const STYLE_END = /<\/style\s*>/gi;
// Elements whose text is never shown.
const HIDDEN = new Set(["style", "script", "title", "xml", "template"]);
const CELL = new Set(["td", "th"]);
// Elements shown without text of their own: one outside a cell means the fragment holds more than the table.
const SHOWN_EMPTY = new Set(["br", "hr", "img", "input", "button", "select", "textarea", "svg", "canvas", "video", "audio", "iframe", "object", "embed"]);
// The HTML standard's limits on a span.
const MAX_COLSPAN = 1000;
const MAX_ROWSPAN = 65534;
const ENTITIES: Readonly<Record<string, string>> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const ENTITY = /&(?:#(\d{1,7})|#[xX]([\da-fA-F]{1,6})|([A-Za-z]+));/g;
const HEX = 16;
const LARGEST_CODE_POINT = 0x10ffff;
const SURROGATE_FIRST = 0xd800;
const SURROGATE_LAST = 0xdfff;
const REPLACEMENT_CHARACTER = "\uFFFD";

export interface TableCell {
  attributes: ReadonlyMap<string, string>;
  text: string;
}

interface PlacedCell {
  row: number;
  col: number;
  cell: TableCell;
}

/** The table's cells on its grid, and the grid's size. */
export interface HtmlTable {
  cells: PlacedCell[];
  width: number;
  height: number;
}

/** The character a numeric reference or CSS escape names; U+FFFD for one naming none (zero, a surrogate, past
 *  U+10FFFF), as browsers read both. */
export function namedCharacter(codePoint: number): string {
  const surrogate = codePoint >= SURROGATE_FIRST && codePoint <= SURROGATE_LAST;
  return codePoint > 0 && codePoint <= LARGEST_CODE_POINT && !surrogate ? String.fromCodePoint(codePoint) : REPLACEMENT_CHARACTER;
}

/** `text` with its character references written out; an unknown one is left as written. */
export function decodedEntities(text: string): string {
  return text.replace(ENTITY, (entity, decimal: string | undefined, hex: string | undefined, name: string | undefined) => {
    if (decimal !== undefined) return namedCharacter(Number(decimal));
    if (hex !== undefined) return namedCharacter(Number.parseInt(hex, HEX));
    return ENTITIES[(name ?? "").toLowerCase()] ?? entity;
  });
}

/** Whether `text` may hold a reference read otherwise than a browser would (an unknown name, no `;`): anything after
 *  `&` but the six names and numbers ended by `;`. A cell's text is then left to the clipboard's plain text. */
export function holdsUncertainReference(text: string): boolean {
  const certainRemoved = text.replace(ENTITY, (entity, _decimal, _hex, name: string | undefined) =>
    name === undefined || name.toLowerCase() in ENTITIES ? "" : entity,
  );
  return /&[#A-Za-z]/.test(certainRemoved);
}

/** A tag's attributes, names in small letters, values decoded; an attribute written bare has the empty value. */
export function attributesOf(source: string): Map<string, string> {
  return new Map(
    [...source.matchAll(ATTRIBUTE)].map(([, name = "", double, single, bare]): [string, string] => [
      name.toLowerCase(),
      decodedEntities(double ?? single ?? bare ?? ""),
    ]),
  );
}

/** Shown text as HTML shows it: runs of white space one space, a line break kept, the ends trimmed. */
export const shownText = (raw: string): string =>
  raw
    .split("\n")
    .map((line) => line.replace(/[ \t\r\f]+/g, " ").trim())
    .join("\n");

interface Scan {
  rows: TableCell[][];
  open: { attributes: Map<string, string>; parts: string[] } | null;
  tables: number;
  depth: number;
  hidden: string | null;
  stray: boolean;
}

function closeCell(scan: Scan): void {
  if (!scan.open) return;
  scan.rows[scan.rows.length - 1]?.push({ attributes: scan.open.attributes, text: shownText(scan.open.parts.join("")) });
  scan.open = null;
}

// Inside a hidden element (a script's text, a style sheet) nothing is a tag but its own end.
function openTag(scan: Scan, name: string, attributeSource: string): void {
  if (scan.hidden !== null) return;
  if (HIDDEN.has(name)) scan.hidden = name;
  else if (name === "table") {
    scan.tables += 1;
    scan.depth += 1;
  } else if (scan.depth === 1 && name === "tr") {
    closeCell(scan);
    scan.rows.push([]);
  } else if (scan.depth === 1 && CELL.has(name)) {
    closeCell(scan);
    if (scan.rows.length === 0) scan.rows.push([]);
    scan.open = { attributes: attributesOf(attributeSource), parts: [] };
  } else if (name === "br" && scan.open) scan.open.parts.push("\n");
  else if (!scan.open && SHOWN_EMPTY.has(name)) scan.stray = true;
}

function closeTag(scan: Scan, name: string): void {
  if (scan.hidden !== null) {
    if (scan.hidden === name) scan.hidden = null;
  } else if (name === "table") {
    closeCell(scan);
    scan.depth = Math.max(0, scan.depth - 1);
  } else if (name === "tr" || CELL.has(name)) closeCell(scan);
}

function textRun(scan: Scan, text: string): void {
  if (scan.hidden !== null) return;
  if (scan.open) {
    scan.open.parts.push(decodedEntities(text.replace(/[\r\n]/g, " ")));
    if (holdsUncertainReference(text)) scan.stray = true;
  } else if (decodedEntities(text).trim() !== "") scan.stray = true;
}

/** The rows of the fragment's table, or null when it does not hold exactly one table and nothing else to show. */
function scannedRows(html: string, meter: WorkMeter): TableCell[][] | null {
  const scan: Scan = { rows: [], open: null, tables: 0, depth: 0, hidden: null, stray: false };
  for (const { start, end, tagName, closing, attributeSource, isText } of htmlTokens(html, meter)) {
    if (tagName !== undefined) (closing ? closeTag : openTag)(scan, tagName.toLowerCase(), attributeSource);
    else if (isText) textRun(scan, html.slice(start, end));
  }
  closeCell(scan);
  return scan.tables === 1 && scan.depth <= 1 && !scan.stray && scan.rows.length > 0 ? scan.rows : null;
}

/** `parseInt` reads a span as HTML does (`+`, digits, rest ignored); `rowspan="0"` reaches the last row. */
const spanOf = (cell: TableCell, name: "colspan" | "rowspan", limit: number): number => {
  const span = Number.parseInt(cell.attributes.get(name) ?? "", 10);
  if (span === 0 && name === "rowspan") return limit;
  return Number.isFinite(span) && span >= 1 ? Math.min(span, limit) : 1;
};

/** Where placing writes: the cells so far, and for each column the row an earlier row's span covers it until. */
interface Grid {
  cells: PlacedCell[];
  coveredUntil: number[];
  rowCount: number;
  maxWidth: number;
  /** Told each column looked at or covered. */
  meter: WorkMeter;
}

/** The first column from `col` on `row` that no earlier row's span covers. */
function freeColumn(grid: Grid, row: number, col: number): number {
  let free = col;
  while ((grid.coveredUntil[free] ?? 0) > row) free += 1;
  grid.meter(free - col + 1);
  return free;
}

function cover(grid: Grid, left: number, right: number, bottom: number): void {
  const { coveredUntil } = grid;
  grid.meter(right - left);
  Array.from({ length: right - left }, (_, offset) => left + offset).forEach((col) => {
    coveredUntil[col] = Math.max(coveredUntil[col] ?? 0, bottom);
  });
}

/** Places one row's cells, each in the first column from the last one's end that no span covers, noting the columns
 *  its span covers below; stops past the grid's widest; answers where the row ends. */
function placeRow(cellsOfRow: readonly TableCell[], row: number, grid: Grid): number {
  const end = { col: 0 };
  cellsOfRow.every((cell) => {
    const col = freeColumn(grid, row, end.col);
    end.col = col + spanOf(cell, "colspan", MAX_COLSPAN);
    const bottom = row + Math.min(spanOf(cell, "rowspan", MAX_ROWSPAN), grid.rowCount - row);
    grid.cells.push({ row, col, cell });
    if (bottom > row + 1) cover(grid, col, end.col, bottom);
    return end.col <= grid.maxWidth;
  });
  return end.col;
}

/** The rows' cells placed on a grid, a span reaching past the last row ending there. Placing stops once the grid is
 *  known to cover more than `maxCells`, so a table too large to paste costs no more than one that fits; its cells are
 *  then left out and its width is as far as placing went. */
function placed(rows: readonly TableCell[][], maxCells: number, meter: WorkMeter): HtmlTable {
  const grid: Grid = { cells: [], coveredUntil: [], rowCount: rows.length, maxWidth: Math.floor(maxCells / rows.length), meter };
  const size = { width: 0 };
  const fits = rows.every((cellsOfRow, row) => {
    size.width = Math.max(size.width, placeRow(cellsOfRow, row, grid));
    return size.width * rows.length <= maxCells;
  });
  return { cells: fits ? grid.cells : [], width: size.width, height: rows.length };
}

/** The fragment's one table on its grid, or null when the fragment is not one table alone; past `maxCells`, its size
 *  without its cells. `meter` is told the reading's and the placing's work. */
export function htmlTable(html: string, maxCells = Number.POSITIVE_INFINITY, meter: WorkMeter = unmetered): HtmlTable | null {
  const rows = scannedRows(html, meter);
  return rows === null ? null : placed(rows, maxCells, meter);
}

/** Finds the first `</style>` starting at or after a place, places only moving forward; `meter` is told the search for
 *  every end tag, then each one passed. */
function styleEndFinder(html: string, meter: WorkMeter): (from: number) => RegExpExecArray | undefined {
  const styleEnds = [...html.matchAll(STYLE_END)];
  meter(html.length);
  const walk = { nextEnd: 0 };
  return (from) => {
    while ((styleEnds[walk.nextEnd]?.index ?? html.length) < from) {
      walk.nextEnd += 1;
      meter(1);
    }
    return styleEnds[walk.nextEnd];
  };
}

/** The text of the fragment's `<style>` blocks, where Excel names each class's number format: each opened by a
 *  `style` tag (not one inside a comment or an attribute value) and ended by the next `</style>`. */
export function styleText(html: string, meter: WorkMeter = unmetered): string {
  const tokenAt = htmlTokenizer(html, meter);
  const styleEndFrom = styleEndFinder(html, meter);
  const blocks: string[] = [];
  const walk = { at: 0 };
  while (walk.at < html.length) {
    const { end, tagName, closing } = tokenAt(walk.at);
    walk.at = end;
    if (closing || tagName?.toLowerCase() !== "style") continue;
    const styleEnd = styleEndFrom(end);
    if (styleEnd === undefined) break;
    blocks.push(html.slice(end, styleEnd.index));
    walk.at = styleEnd.index + styleEnd[0].length;
  }
  return blocks.join("\n");
}
