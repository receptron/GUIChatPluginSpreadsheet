// The cells a change to one cell would move: the formula cells that read it, and the ones that read
// those, for the agent about to change it. Excel shows this only by hand, an arrow level at a time.

import { NO_CUSTOM_FUNCTIONS, type CustomFunctionSet } from "agentcalc/internal/customFunctions";
import { referencedAreas, type CellArea } from "./errorOrigins";
import { cellName, cut, valueText } from "./explainText";
import { calculatedAt, calculatedWorkbook, formulaIn, locateCell, sheetIndex, type Workbook } from "./workbookCells";
import type { SpreadsheetSheet } from "./types";

/** How many cells one reply lists the dependents of; the rest are counted. */
export const DEPENDENTS_CELLS = 5;
/** How many dependents of one cell are listed; the rest are counted. */
export const DEPENDENTS_LISTED = 10;
/** The walk stops once it has found this many, so a reply costs no more for a cell the whole workbook reads. */
export const DEPENDENTS_TRACED = 1_000;

/** A place in the workbook. */
export interface Place {
  sheet: number;
  row: number;
  col: number;
}

/** A formula cell, with the areas its formula names. */
export interface FormulaCell extends Place {
  formula: string;
  areas: CellArea[];
}

/** A dependent, with the dependent it reads the asked cell through, or null when it reads it directly. */
export interface Dependent {
  cell: FormulaCell;
  through: FormulaCell | null;
}

/** Every formula cell of the workbook, sheet by sheet in reading order. */
function formulaCells(workbook: Workbook): FormulaCell[] {
  const sheetNames = workbook.sheets.map((sheet) => sheet.name);
  return workbook.sheets.flatMap((sheet, index) =>
    sheet.data.flatMap((row, rowIndex) =>
      row.flatMap((cell, colIndex) => {
        const formula = formulaIn(cell);
        if (formula === null) return [];
        const areas = referencedAreas(workbook.formulaWritten(index, rowIndex, colIndex, formula), sheet.name, sheetNames);
        return [{ sheet: index, row: rowIndex, col: colIndex, formula, areas }];
      }),
    ),
  );
}

const keyOf = ({ sheet, row, col }: Place): string => `${sheet}:${row}:${col}`;

/** A range a formula names, with that formula. */
interface RangeReader {
  cell: FormulaCell;
  area: CellArea;
}

/** Who reads what, each list in reading order: the formulas naming a single cell, by its key; the
 *  ranges at most RANGE_BUCKET_SPAN columns wide, by each column they cover (a whole column among
 *  them); other ranges at most that many rows tall, by each row (a whole row among them); and the
 *  rest, large blocks both ways, by sheet. A lookup looks only at the ranges that could hold the cell. */
interface ReaderIndex {
  singles: Map<string, FormulaCell[]>;
  byColumn: Map<string, RangeReader[]>;
  byRow: Map<string, RangeReader[]>;
  blocks: Map<number, RangeReader[]>;
}

/** A range at most this many columns wide, or rows tall, is listed under each of them. */
const RANGE_BUCKET_SPAN = 64;

const lineKey = (sheet: number, line: number): string => `${sheet}:${line}`;

const linesOf = (first: number, last: number): number[] => Array.from({ length: last - first + 1 }, (_, offset) => first + offset);

function addTo<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const list = map.get(key) ?? [];
  list.push(value);
  map.set(key, list);
}

function addRange(index: ReaderIndex, sheet: number, reader: RangeReader): void {
  const { top, bottom, left, right } = reader.area;
  if (right - left < RANGE_BUCKET_SPAN) linesOf(left, right).forEach((col) => addTo(index.byColumn, lineKey(sheet, col), reader));
  else if (bottom - top < RANGE_BUCKET_SPAN) linesOf(top, bottom).forEach((row) => addTo(index.byRow, lineKey(sheet, row), reader));
  else addTo(index.blocks, sheet, reader);
}

/** The index of the formula cells' areas, each area on the sheet it names (an area on no sheet is dropped). */
function readerIndex(workbook: Workbook, cells: FormulaCell[]): ReaderIndex {
  const index: ReaderIndex = { singles: new Map(), byColumn: new Map(), byRow: new Map(), blocks: new Map() };
  cells.forEach((cell) =>
    cell.areas.forEach((area) => {
      const sheet = sheetIndex(workbook, area.sheet);
      if (sheet < 0) return;
      if (area.top !== area.bottom || area.left !== area.right) addRange(index, sheet, { cell, area });
      else addTo(index.singles, keyOf({ sheet, row: area.top, col: area.left }), cell);
    }),
  );
  return index;
}

const inside = (area: CellArea, { row, col }: Place): boolean => area.top <= row && row <= area.bottom && area.left <= col && col <= area.right;

const readingOrder = (a: Place, b: Place): number => a.sheet - b.sheet || a.row - b.row || a.col - b.col;

/** Two lists already in reading order, merged into one in reading order. */
function merged(first: FormulaCell[], second: FormulaCell[]): FormulaCell[] {
  const out: FormulaCell[] = [];
  const at = { first: 0, second: 0 };
  while (at.first < first.length || at.second < second.length) {
    const a = first[at.first];
    const b = second[at.second];
    const takeFirst = b === undefined || (a !== undefined && readingOrder(a, b) <= 0);
    const next = takeFirst ? a : b;
    if (next !== undefined) out.push(next);
    if (takeFirst) at.first += 1;
    else at.second += 1;
  }
  return out;
}

const holding = (readers: RangeReader[] | undefined, place: Place): FormulaCell[] =>
  (readers ?? []).filter((reader) => inside(reader.area, place)).map((reader) => reader.cell);

/** The formula cells that name the place, alone or inside a range, in reading order: every list of
 *  the index is built in that order, so a bounded level keeps the earliest readers. */
const readersOf = (index: ReaderIndex, place: Place): FormulaCell[] =>
  [
    holding(index.byColumn.get(lineKey(place.sheet, place.col)), place),
    holding(index.byRow.get(lineKey(place.sheet, place.row)), place),
    holding(index.blocks.get(place.sheet), place),
  ].reduce(merged, index.singles.get(keyOf(place)) ?? []);

/** The next level out: the formula cells not yet found that read a cell of `level`, each with the
 *  first cell of `level` it reads, in reading order. `found` gains them. It stops one past `room`,
 *  so a cell thousands of formulas read costs no more than the bound. */
function nextLevel(index: ReaderIndex, level: (FormulaCell | Place)[], found: Set<string>, room: number): Dependent[] {
  const next: Dependent[] = [];
  level.some((place) =>
    readersOf(index, place).some((cell) => {
      if (found.has(keyOf(cell))) return false;
      found.add(keyOf(cell));
      next.push({ cell, through: "formula" in place ? place : null });
      return next.length > room;
    }),
  );
  return next.toSorted((a, b) => readingOrder(a.cell, b.cell));
}

/** Adds each level's dependents to `dependents`, out from `level`, until a level finds none or
 *  more than DEPENDENTS_TRACED are found; whether it stopped with more left. */
function walk(index: ReaderIndex, level: (FormulaCell | Place)[], found: Set<string>, dependents: Dependent[]): boolean {
  if (level.length === 0) return false;
  if (dependents.length > DEPENDENTS_TRACED) return true;
  const next = nextLevel(index, level, found, DEPENDENTS_TRACED - dependents.length);
  next.forEach((dependent) => dependents.push(dependent));
  return walk(
    index,
    next.map((dependent) => dependent.cell),
    found,
    dependents,
  );
}

/** Every formula cell of the workbook, and the formula cells that name a place, alone or inside a range. */
export function formulaReaders(workbook: Workbook): { formulas: FormulaCell[]; readersOf: (place: Place) => FormulaCell[] } {
  const formulas = formulaCells(workbook);
  const index = readerIndex(workbook, formulas);
  return { formulas, readersOf: (place) => readersOf(index, place) };
}

/** The dependents of the `starts`, level by level, at most DEPENDENTS_TRACED of them; a start is never its own. */
export function dependentsOf(workbook: Workbook, starts: Place[]): { dependents: Dependent[]; stopped: boolean } {
  const dependents: Dependent[] = [];
  const stopped = walk(readerIndex(workbook, formulaCells(workbook)), starts, new Set(starts.map(keyOf)), dependents);
  return { dependents: dependents.slice(0, DEPENDENTS_TRACED), stopped };
}

/** A place's name, its sheet named when it is not `ownSheet`. */
export const placeName = (workbook: Workbook, place: Place, ownSheet: string): string =>
  cellName(workbook.sheets[place.sheet]?.name ?? "", place.row, place.col, ownSheet);

/** Where a dependent's value comes from: `from =C1/2, through Summary!C1`. */
export function dependentSource(workbook: Workbook, { cell, through }: Dependent, ownSheet: string): string {
  const via = through === null ? "" : `, through ${placeName(workbook, through, ownSheet)}`;
  return `from ${cut(cell.formula)}${via}`;
}

/** One dependent: `Summary!D1 = 11, from =C1/2, through Summary!C1`. */
function dependentText(workbook: Workbook, dependent: Dependent, ownSheet: string): string {
  const { cell } = dependent;
  const value = valueText(calculatedAt(workbook, cell.sheet, cell.row, cell.col));
  return `${placeName(workbook, cell, ownSheet)} = ${value}, ${dependentSource(workbook, dependent, ownSheet)}`;
}

/** The dependents of the cell `written` names, as a sentence. */
function dependentsSentence(workbook: Workbook, written: string): string {
  const place = locateCell(workbook, written);
  if (typeof place === "string") return place;
  const asked = cellName(place.ownSheet, place.row, place.col, "");
  const { dependents, stopped } = dependentsOf(workbook, [place]);
  if (dependents.length === 0) return `No formula cell reads ${asked}.`;
  const count = stopped ? `more than ${DEPENDENTS_TRACED}; the walk stopped there` : `${dependents.length} in all`;
  const listed = dependents.slice(0, DEPENDENTS_LISTED).map((dependent) => dependentText(workbook, dependent, place.ownSheet));
  const more = dependents.length > DEPENDENTS_LISTED ? `; and ${dependents.length - DEPENDENTS_LISTED} more` : "";
  return `Cells that read ${asked} (${count}): ${listed.join("; ")}${more}.`;
}

/** The dependents of each cell asked about, at most DEPENDENTS_CELLS of them. */
export function dependentCells(sheets: SpreadsheetSheet[], cells: string[], functions: CustomFunctionSet = NO_CUSTOM_FUNCTIONS): string[] {
  if (cells.length === 0) return [];
  const workbook = calculatedWorkbook(sheets, functions);
  const listed = cells.slice(0, DEPENDENTS_CELLS).map((cell) => dependentsSentence(workbook, cell));
  const more = cells.length - DEPENDENTS_CELLS;
  return more > 0 ? [...listed, `${more} more cell(s) not looked at: at most ${DEPENDENTS_CELLS} a reply.`] : listed;
}

/** The text a reply carries about them, or "" when none were asked about. */
export function dependentCellsNote(lines: string[]): string {
  return lines.length === 0 ? "" : `\nThe cells that read the cells asked about:\n${lines.map((line) => `- ${line}`).join("\n")}`;
}
