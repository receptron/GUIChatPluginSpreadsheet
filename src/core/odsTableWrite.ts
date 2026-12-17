// One worksheet of the Excel download (a SheetJS worksheet) as an OpenDocument `<table:table>`: its columns with their
// widths and hidden flags, its rows with theirs, and its cells (odsCells.ts), merged blocks spanned over covered cells,
// and array formulas spanned over their matrix: those entered so, a dynamic-array formula over the cells it spills into,
// and one that implicit intersection would change over itself, as LibreOffice writes an Excel workbook's formulas.
// Runs of empty cells and rows are written once, repeated. Pure.

import type { AxisSpan } from "./axisSpans";
import { odsCell, type CellNotes, type WrittenCell } from "./odsCells";
import { odsCellFormula } from "./odsFormulaWrite";
import { xmlText } from "./odsXml";

/** A rectangle of cells, 0-based and inclusive. */
export interface CellBlock {
  top: number;
  left: number;
  bottom: number;
  right: number;
}

/** What a sheet's table is written from: its cells by `row,col`, its extent, merged blocks and layout. */
export interface TableSource {
  name: string;
  cells: ReadonlyMap<string, WrittenCell>;
  /** The blocks array formulas answer into, by their top-left cell's `row,col`: a dynamic-array formula's spill among them. */
  arrays: ReadonlyMap<string, CellBlock>;
  merges: readonly CellBlock[];
  columns: readonly AxisSpan[];
  rows: readonly AxisSpan[];
  hidden: boolean;
  /** The sheet's own named expressions, as their XML. */
  namesXml: string;
}

/** Names the automatic styles the tables use, one for each distinct key, and lists them. */
export interface StyleNames {
  cellStyle: (format: string) => string;
  columnStyle: (widthPx: number) => string;
  rowStyle: (heightPx: number) => string;
}

const keyOf = (row: number, col: number): string => `${row},${col}`;

const blockCells = ({ top, left, bottom, right }: CellBlock): string[] =>
  Array.from({ length: bottom - top + 1 }, (_, dr) => Array.from({ length: right - left + 1 }, (__, dc) => keyOf(top + dr, left + dc))).flat();

/** Each cell `blocks` cover but their top-left one. */
const coveredBy = (blocks: Iterable<CellBlock>): ReadonlySet<string> => new Set([...blocks].flatMap((block) => blockCells(block).slice(1)));

/** The parts a layout sets at `index`, from its disjoint spans. */
const partsAt = (spans: readonly AxisSpan[], index: number): AxisSpan | undefined => spans.find(({ first, last }) => first <= index && index <= last);

// An element spanning a merge or a matrix is written once each time: a reader spans from the first of a run only.
// Text holding the same words only stops a run, which costs nothing but bytes.
const spansCells = (item: string): boolean => item.includes("-spanned=");

/** Equal neighbours of `items` as runs: each item once, with how many times it repeats. */
function runsOf(items: readonly string[]): { item: string; count: number }[] {
  return items.reduce<{ item: string; count: number }[]>((runs, item) => {
    const last = runs[runs.length - 1];
    if (last !== undefined && last.item === item && !spansCells(item)) last.count += 1;
    else runs.push({ item, count: 1 });
    return runs;
  }, []);
}

/** A run's element: `<name repeat="n" …/>` once for the run, or the element as it is when it stands alone. */
function repeated(element: string, name: string, count: number): string {
  if (count === 1) return element;
  const attribute = name === "table:table-row" ? "table:number-rows-repeated" : "table:number-columns-repeated";
  return element.replace(`<${name}`, `<${name} ${attribute}="${count}"`);
}

/** The stretches of `from` to `to` (exclusive) over which the layout sets the same parts, each with its span (none for a gap). */
function stretches(spans: readonly AxisSpan[], from: number, to: number): { count: number; span: AxisSpan | undefined }[] {
  const edges = [from, to, ...spans.flatMap((span) => [span.first, span.last + 1])].filter((edge) => edge >= from && edge <= to);
  const sorted = [...new Set(edges)].toSorted((a, b) => a - b);
  return sorted.slice(0, -1).map((first, index) => ({ count: (sorted[index + 1] ?? first) - first, span: partsAt(spans, first) }));
}

const laidOut = (spans: readonly AxisSpan[]): number => Math.max(0, ...spans.map((span) => span.last + 1));

/** The extent a table must reach: past its last cell, merged block, spill and laid-out row or column. */
function extentOf(source: TableSource): { rows: number; columns: number; dataRows: number; dataColumns: number } {
  const places = [...source.cells.keys()].map((key) => key.split(",").map(Number));
  const blocks = [...source.merges, ...source.arrays.values()];
  const dataRows = Math.max(0, ...places.map(([row = 0]) => row + 1), ...blocks.map((block) => block.bottom + 1));
  const dataColumns = Math.max(1, ...places.map(([, col = 0]) => col + 1), ...blocks.map((block) => block.right + 1));
  return { rows: Math.max(dataRows, laidOut(source.rows)), columns: Math.max(dataColumns, laidOut(source.columns)), dataRows, dataColumns };
}

const visibility = (span: AxisSpan | undefined): string => (span?.hidden === true ? ' table:visibility="collapse"' : "");

function columnsXml(source: TableSource, columns: number, styles: StyleNames): string {
  const elements = stretches(source.columns, 0, columns).map(({ count, span }) => {
    const style = span?.size === undefined ? "" : ` table:style-name="${styles.columnStyle(span.size)}"`;
    return { item: `<table:table-column${style}${visibility(span)}/>`, count };
  });
  return elements.map(({ item, count }) => repeated(item, "table:table-column", count)).join("");
}

/** The attributes spanning a merged block or an array formula's matrix from the cell at `key`. */
function spanAttributes(placement: Placement, key: string, asArray: boolean): string {
  const merge = placement.mergeAnchors.get(key);
  const array = placement.arrays.get(key) ?? (asArray ? { top: 0, left: 0, bottom: 0, right: 0 } : undefined);
  const merged =
    merge === undefined ? "" : ` table:number-columns-spanned="${merge.right - merge.left + 1}" table:number-rows-spanned="${merge.bottom - merge.top + 1}"`;
  const matrix =
    array === undefined
      ? ""
      : ` table:number-matrix-columns-spanned="${array.right - array.left + 1}" table:number-matrix-rows-spanned="${array.bottom - array.top + 1}"`;
  return `${merged}${matrix}`;
}

interface Placement {
  mergeAnchors: ReadonlyMap<string, CellBlock>;
  merged: ReadonlySet<string>;
  arrays: ReadonlyMap<string, CellBlock>;
  inArrays: ReadonlySet<string>;
}

/** What writing the cell at `row`, `col` met. */
export interface PlacedNotes extends CellNotes {
  row: number;
  col: number;
}

/** One cell's element, and what writing it met. */
function cellXml(source: TableSource, placement: Placement, key: string, styles: StyleNames): { xml: string; notes: CellNotes | null } {
  const name = placement.merged.has(key) ? "table:covered-table-cell" : "table:table-cell";
  const cell = source.cells.get(key);
  if (cell === undefined) return { xml: `<${name}${spanAttributes(placement, key, false)}/>`, notes: null };
  const written = odsCell(cell, source.name, placement.inArrays.has(key));
  const style = written.format === null ? "" : ` table:style-name="${styles.cellStyle(written.format)}"`;
  const element = `<${name}${style} ${written.attributes}${spanAttributes(placement, key, written.asArray && !placement.inArrays.has(key))}`;
  return { xml: written.content === "" ? `${element}/>` : `${element}>${written.content}</${name}>`, notes: written.notes };
}

/** A row's cells up to its last one that holds anything, runs of empty ones repeated; one empty cell for an empty row. */
function rowCells(cells: readonly string[]): string {
  const empty = new Set(["<table:table-cell/>"]);
  const lastFull = cells.findLastIndex((cell) => !empty.has(cell));
  if (lastFull < 0) return "<table:table-cell/>";
  return runsOf(cells.slice(0, lastFull + 1))
    .map(({ item, count }) => repeated(item, item.startsWith("<table:covered") ? "table:covered-table-cell" : "table:table-cell", count))
    .join("");
}

function rowStart(span: AxisSpan | undefined, styles: StyleNames): string {
  const style = span?.size === undefined ? "" : ` table:style-name="${styles.rowStyle(span.size)}"`;
  return `<table:table-row${style}${visibility(span)}>`;
}

/** The rows past the last that holds a cell, as the layout sets them, each stretch once, repeated. */
const trailingRows = (source: TableSource, from: number, to: number, styles: StyleNames): string[] =>
  stretches(source.rows, from, to).map(({ count, span }) =>
    repeated(`${rowStart(span, styles)}<table:table-cell/></table:table-row>`, "table:table-row", count),
  );

// An array formula ODS cannot hold is kept as its values, each answer in its own cell: spanned from an anchor holding
// only its own answer, the anchor's answer would fill the matrix.
const heldArrays = (source: TableSource): ReadonlyMap<string, CellBlock> =>
  new Map(
    [...source.arrays].filter(([key]) => {
      const formula = source.cells.get(key)?.f;
      return formula !== undefined && odsCellFormula(formula, source.name) !== null;
    }),
  );

/** The sheet as a `<table:table>`, with the notes of each cell written. */
export function odsTableXml(source: TableSource, styles: StyleNames, tableStyle: string): { xml: string; notes: PlacedNotes[] } {
  const extent = extentOf(source);
  const mergeAnchors = new Map(source.merges.map((block) => [keyOf(block.top, block.left), block]));
  const arrays = heldArrays(source);
  const placement = { mergeAnchors, merged: coveredBy(source.merges), arrays, inArrays: coveredBy(arrays.values()) };
  const notes: PlacedNotes[] = [];
  const dataRows = Array.from({ length: extent.dataRows }, (_, row) => {
    const cells = Array.from({ length: extent.dataColumns }, (__, col) => cellXml(source, placement, keyOf(row, col), styles));
    cells.forEach((cell, col) => cell.notes !== null && notes.push({ ...cell.notes, row, col }));
    return `${rowStart(partsAt(source.rows, row), styles)}${rowCells(cells.map((cell) => cell.xml))}</table:table-row>`;
  });
  const rowsXml = [
    ...runsOf(dataRows).map(({ item, count }) => repeated(item, "table:table-row", count)),
    ...trailingRows(source, extent.dataRows, extent.rows, styles),
  ];
  const xml = `<table:table table:name="${xmlText(source.name)}" table:style-name="${tableStyle}">${columnsXml(source, extent.columns, styles)}${rowsXml.join("")}${source.namesXml}</table:table>`;
  return { xml, notes };
}
