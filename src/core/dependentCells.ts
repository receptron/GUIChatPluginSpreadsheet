// The cells a change to one cell would move: the formula cells that read it, and the ones that read
// those, for the agent about to change it. Excel shows this only by hand, an arrow level at a time.

import { NO_CUSTOM_FUNCTIONS, type CustomFunctionSet } from "../engine/customFunctions";
import { referencedAreas, type CellArea } from "./errorOrigins";
import { cellName, cut, valueText } from "./explainText";
import { calculatedAt, calculatedWorkbook, formulaIn, locateCell, type Workbook } from "./workbookCells";
import type { SpreadsheetSheet } from "./types";

/** How many cells one reply lists the dependents of; the rest are counted. */
export const DEPENDENTS_CELLS = 5;
/** How many dependents of one cell are listed; the rest are counted. */
export const DEPENDENTS_LISTED = 10;
/** The walk stops once it has found this many, so a reply costs no more for a cell the whole workbook reads. */
export const DEPENDENTS_TRACED = 1_000;

/** A place in the workbook. */
interface Place {
  sheet: number;
  row: number;
  col: number;
}

/** A formula cell, with the areas its formula names. */
interface FormulaCell extends Place {
  formula: string;
  areas: CellArea[];
}

/** A dependent, with the dependent it reads the asked cell through, or null when it reads it directly. */
interface Dependent {
  cell: FormulaCell;
  through: FormulaCell | null;
}

/** Every formula cell of the workbook, sheet by sheet in reading order. */
function formulaCells(workbook: Workbook): FormulaCell[] {
  return workbook.sheets.flatMap((sheet, index) =>
    sheet.data.flatMap((row, rowIndex) =>
      row.flatMap((cell, colIndex) => {
        const formula = formulaIn(cell);
        return formula === null ? [] : [{ sheet: index, row: rowIndex, col: colIndex, formula, areas: referencedAreas(formula, sheet.name) }];
      }),
    ),
  );
}

const keyOf = ({ sheet, row, col }: Place): string => `${sheet}:${row}:${col}`;

/** Who reads what: the formulas naming each single cell, by that cell's key, and every range a formula names. */
interface ReaderIndex {
  singles: Map<string, FormulaCell[]>;
  ranges: { cell: FormulaCell; sheet: number; area: CellArea }[];
}

/** The index of the formula cells' areas, each area on the sheet it names (an area on no sheet is dropped). */
function readerIndex(workbook: Workbook, cells: FormulaCell[]): ReaderIndex {
  const index: ReaderIndex = { singles: new Map(), ranges: [] };
  cells.forEach((cell) =>
    cell.areas.forEach((area) => {
      const sheet = workbook.sheets.findIndex((each) => each.name === area.sheet);
      if (sheet < 0) return;
      if (area.top !== area.bottom || area.left !== area.right) index.ranges.push({ cell, sheet, area });
      else {
        const key = keyOf({ sheet, row: area.top, col: area.left });
        const readers = index.singles.get(key) ?? [];
        readers.push(cell);
        index.singles.set(key, readers);
      }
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

/** The formula cells that name the place, alone or inside a range, in reading order: both lists of
 *  the index are built in that order, so a bounded level keeps the earliest readers. */
const readersOf = (index: ReaderIndex, place: Place): FormulaCell[] =>
  merged(
    index.singles.get(keyOf(place)) ?? [],
    index.ranges.filter((range) => range.sheet === place.sheet && inside(range.area, place)).map((range) => range.cell),
  );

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
  return next.sort((a, b) => readingOrder(a.cell, b.cell));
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

/** The dependents of `start`, level by level, at most DEPENDENTS_TRACED of them. */
function dependentsOf(workbook: Workbook, start: Place): { dependents: Dependent[]; stopped: boolean } {
  const dependents: Dependent[] = [];
  const stopped = walk(readerIndex(workbook, formulaCells(workbook)), [start], new Set([keyOf(start)]), dependents);
  return { dependents: dependents.slice(0, DEPENDENTS_TRACED), stopped };
}

/** One dependent: `Summary!D1 = 11, from =C1/2, through Summary!C1`. */
function dependentText(workbook: Workbook, { cell, through }: Dependent, ownSheet: string): string {
  const name = (place: Place): string => cellName(workbook.sheets[place.sheet]?.name ?? "", place.row, place.col, ownSheet);
  const value = valueText(calculatedAt(workbook, cell.sheet, cell.row, cell.col));
  const via = through === null ? "" : `, through ${name(through)}`;
  return `${name(cell)} = ${value}, from ${cut(cell.formula)}${via}`;
}

/** The dependents of the cell `written` names, as a sentence. */
function dependentsSentence(workbook: Workbook, written: string): string {
  const place = locateCell(workbook, written);
  if (typeof place === "string") return place;
  const asked = cellName(place.ownSheet, place.row, place.col, "");
  const { dependents, stopped } = dependentsOf(workbook, place);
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
