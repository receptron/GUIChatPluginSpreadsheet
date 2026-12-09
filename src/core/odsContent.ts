// The tables of an .ods file's content.xml as far as the import needs them besides what SheetJS reads: each
// table's name, whether its style hides it, and the formula and text stored at each cell, placed the way
// SheetJS places cells (a row or cell repeated covers that many rows or columns). Repeat counts are counted as
// SheetJS reads them, whatever they hold; a table with one that is not a whole number is marked. Pure.

import { odsCellText } from "./odsCellText";
import { plainXmlMarkup } from "./xmlLexical";
import { odsDateSerial } from "./odsDate";
import { decodedXml } from "./xlsxDataTableImport";
import { xmlElements } from "./xmlElements";

/** What a cell stores, once for a block of cells: a cell repeated across columns, in a row repeated down rows.
 *  `text` is a text cell's text (a formula's text answer included). */
export interface OdsCellBlock {
  row: number;
  col: number;
  rows: number;
  cols: number;
  formula?: string;
  text?: string;
  /** A date cell's serial, counted as the file counts it. */
  serial?: number;
  /** An array formula's (Ctrl+Shift+Enter) range, as rows and columns from this cell. */
  matrix?: { rows: number; cols: number };
}

/** The most cells an .ods may stand for. A repeat count turns a few bytes into any number of cells, which SheetJS
 *  builds before the import's own limit cuts a sheet, so a file past this is refused; a sheet is cut to far fewer anyway. */
export const MAX_ODS_STORED_CELLS = 1_000_000;

export interface OdsTable {
  name: string;
  hidden: boolean;
  cells: OdsCellBlock[];
  /** How many cells the table stands for: each cell holding anything, once per row and column it repeats over (as
   *  SheetJS builds them), and each array formula's range. */
  storedCells: number;
  /** Set when a repeat count is not a whole number of at least one: SheetJS then places cells over and behind each
   *  other in ways the walk does not follow, so its cells are kept as it reads them. */
  malformedRepeats?: true;
}

// The elements that place cells, with their attributes; a value in quotes may hold `>`.
const ELEMENT = /<(\/?)(?:[\w.-]+:)?(table-row|table-cell|covered-table-cell|table)((?:\s+[\w.:-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g;
const ATTRIBUTE = /(?:[\w.-]+:)?([\w.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
const STYLE = String.raw`(?:[\w.-]+:)?style`;
const HIDDEN_TABLE = /\bdisplay\s*=\s*["']false["']/;

interface Tag {
  closing: boolean;
  selfClosing: boolean;
  element: string;
  attributes: Map<string, string>;
  /** Where the tag starts in the text, and where it ends. */
  start: number;
  end: number;
}

/** A text cell still open: its block, where its markup starts, and the text its attributes give, if any. */
interface OpenCell {
  block: OdsCellBlock;
  markupStart: number;
  stringValue: string | undefined;
}

interface Walk {
  tables: OdsTable[];
  row: number;
  col: number;
  rows: number;
  open: OpenCell | null;
}

/** An element's attributes by local name, values decoded. */
function attributesOf(text: string): Map<string, string> {
  return new Map([...text.matchAll(ATTRIBUTE)].map(([, name = "", double, single]) => [name, decodedXml(double ?? single ?? "")]));
}

/** A row's repeat count as SheetJS reads it (`+value || 1`), so places and counted cells follow what it builds. */
const rowRepeat = (value: string | undefined): number => Number(value ?? "") || 1;

/** A cell's repeat count as SheetJS reads it (`parseInt(value, 10) || 1`). */
const columnRepeat = (value: string | undefined): number => Number.parseInt(value ?? "", 10) || 1;

/** How many cells SheetJS builds for a cell repeated `cols` times in a row repeated `rows` times: its copy loop runs
 *  `i < rows`, so a fraction counts as the next whole row, a count below one as none, and Infinity is refused. */
const builtCells = (rows: number, cols: number): number => (rows > 0 ? Math.ceil(rows) * Math.max(cols, 1) : 0);

/** An array formula's span count: a whole number of at least one, else one. */
const repeat = (value: string | undefined): number => {
  const count = Number.parseInt(value ?? "", 10);
  return Number.isSafeInteger(count) && count >= 1 ? count : 1;
};

/** The names of the table styles that hide a table (`table:display="false"`). */
function hidingStyles(content: string): Set<string> {
  const styles = xmlElements(content, STYLE).map(({ attributes, contentStart, contentEnd }) => ({
    attributes: attributesOf(attributes),
    body: content.slice(contentStart, contentEnd),
  }));
  return new Set(
    styles
      .filter(({ attributes, body }) => attributes.get("family") === "table" && HIDDEN_TABLE.test(body))
      .map(({ attributes }) => attributes.get("name") ?? ""),
  );
}

/** Starts a table, or a row of the current table; ends a row. SheetJS starts the first row at 0 and moves on at its end. */
function tableOrRow(walk: Walk, tag: Tag, hiding: ReadonlySet<string>): void {
  const { element, closing, attributes } = tag;
  if (element === "table" && !closing) {
    walk.tables.push({ name: attributes.get("name") ?? "", hidden: hiding.has(attributes.get("style-name") ?? ""), cells: [], storedCells: 0 });
    Object.assign(walk, { row: -1, col: -1, rows: 1, open: null });
  }
  if (element === "table-row" && closing) Object.assign(walk, { row: walk.row + walk.rows, rows: 1 });
  if (element === "table-row" && !closing)
    Object.assign(walk, { row: Math.max(walk.row, 0), col: -1, rows: rowRepeat(attributes.get("number-rows-repeated")) });
}

/** Finishes the open text cell at its closing tag: its text is its attributes' when given, else its paragraphs'. */
function closeCell(walk: Walk, text: string, tag: Tag): void {
  const open = walk.open;
  if (open === null) return;
  open.block.text = open.stringValue ?? odsCellText(text.slice(open.markupStart, tag.start));
  walk.open = null;
}

/** The rows and columns an array formula's answer spans, or null when the cell holds none. */
function matrixOf(attributes: ReadonlyMap<string, string>): { rows: number; cols: number } | null {
  const rows = attributes.get("number-matrix-rows-spanned");
  const cols = attributes.get("number-matrix-columns-spanned");
  return rows === undefined || cols === undefined ? null : { rows: repeat(rows), cols: repeat(cols) };
}

/** Whether `tag` opens a text cell: SheetJS reads a cell written open without a type as text, an empty one only with the type. */
const isTextCell = (tag: Tag): boolean => {
  const type = tag.attributes.get("value-type");
  return tag.element === "table-cell" && (type === "string" || (type === undefined && !tag.selfClosing));
};

/** Whether SheetJS may make a cell of `tag`: one with a type, a formula, or content. Only an empty self-closed cell is skipped. */
const holdsAnything = ({ selfClosing, attributes }: Tag): boolean => !selfClosing || attributes.has("value-type") || attributes.has("formula");

/** Places one cell, keeping its block when it stores a formula or text. */
function placeCell(walk: Walk, tag: Tag): void {
  const { attributes } = tag;
  const cols = columnRepeat(attributes.get("number-columns-repeated"));
  const formula = attributes.get("formula");
  const stringValue = attributes.get("string-value");
  const serial = attributes.get("value-type") === "date" ? odsDateSerial(attributes.get("date-value") ?? "") : null;
  const matrix = matrixOf(attributes);
  const block: OdsCellBlock = {
    row: walk.row,
    col: walk.col + 1,
    rows: walk.rows,
    cols,
    ...(formula === undefined ? {} : { formula }),
    ...(serial === null ? {} : { serial }),
    ...(matrix === null || formula === undefined ? {} : { matrix }),
  };
  walk.col += cols;
  const table = walk.tables.at(-1);
  if (table !== undefined && holdsAnything(tag))
    table.storedCells += builtCells(walk.rows, cols) + (block.matrix === undefined ? 0 : block.matrix.rows * block.matrix.cols);
  if (tag.element !== "table-cell") return;
  const isText = isTextCell(tag);
  if (isText && !tag.selfClosing) walk.open = { block, markupStart: tag.end, stringValue };
  if (isText && tag.selfClosing && stringValue !== undefined) block.text = stringValue;
  if (formula !== undefined || walk.open?.block === block || block.text !== undefined || serial !== null) table?.cells.push(block);
}

const WHOLE_COUNT = /^[1-9]\d*$/;
const REPEATS = ["number-rows-repeated", "number-columns-repeated"];

/** Whether `tag` gives a repeat count that is not a whole number of at least one. */
const hasMalformedRepeat = ({ attributes }: Tag): boolean => REPEATS.some((name) => attributes.has(name) && !WHOLE_COUNT.test(attributes.get(name) ?? ""));

/** Moves `walk` over one element of `text`. */
function step(walk: Walk, text: string, tag: Tag, hiding: ReadonlySet<string>): void {
  if (tag.element === "table" || tag.element === "table-row") tableOrRow(walk, tag, hiding);
  const table = walk.tables.at(-1);
  if (table !== undefined && !tag.closing && hasMalformedRepeat(tag)) table.malformedRepeats = true;
  if (tag.element === "table" || tag.element === "table-row") return;
  if (tag.closing) closeCell(walk, text, tag);
  else placeCell(walk, tag);
}

/** Each table of `content` (an .ods file's content.xml) in order, with its hidden flag and stored cells. */
export function odsTables(content: string): OdsTable[] {
  const text = plainXmlMarkup(content);
  const hiding = hidingStyles(text);
  const walk: Walk = { tables: [], row: -1, col: -1, rows: 1, open: null };
  [...text.matchAll(ELEMENT)].forEach((match) => {
    const [whole, slash = "", element = "", attributes = "", selfClose = ""] = match;
    const tag = {
      closing: slash === "/",
      selfClosing: selfClose === "/",
      element,
      attributes: attributesOf(attributes),
      start: match.index,
      end: match.index + whole.length,
    };
    // A table written as an empty element holds no cells, and SheetJS leaves it out.
    if (element !== "table" || !tag.selfClosing) step(walk, text, tag, hiding);
  });
  return walk.tables;
}
