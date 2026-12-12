// A workbook's structure, as Excel's Spreadsheet Inquire gives it: each non-blank cell of a sheet as an
// input, a calculation, an output, an unused constant or a label; how many formulas on each sheet read
// each other sheet, and an order of the sheets from inputs to outputs; the formula cells on a circular
// reference; and the formulas whose reads are known only when calculated. "Reads" is the reader index
// `dependents` walks, so an output here is a cell `dependents` finds nothing reading.

import { formulaReaders, type FormulaCell, type Place } from "./dependentCells";
import { readsDynamically } from "./precedentWalk";
import { linkOrder, nodesOnLoops, type Link } from "./sheetOrder";
import { calculatedAt, formulaIn, sheetIndex, type Workbook } from "./workbookCells";
import { isBlankStored } from "./blankStored";

export type CellRole = "input" | "calculation" | "output" | "unused" | "label";

/** One sheet's non-blank cells by role, each list in reading order, and its formulas calling INDIRECT or OFFSET. */
export interface SheetStructure {
  sheet: number;
  roles: Record<CellRole, Place[]>;
  dynamic: Place[];
}

/** How many formulas on sheet `to` name sheet `from`. */
export interface SheetLink extends Link {
  formulas: number;
}

export interface WorkbookStructure {
  sheets: SheetStructure[];
  links: SheetLink[];
  /** The sheets from inputs to outputs, or null when sheets read each other. */
  order: number[] | null;
  /** The formula cells on a circular reference, in reading order. */
  looped: Place[];
}

const keyOf = ({ sheet, row, col }: Place): string => `${sheet}:${row}:${col}`;

/** The cells a formula's result covers: its own, and the rest of the table it spilled. */
function resultCells(workbook: Workbook, cell: Place): Place[] {
  const spill = (workbook.spills[cell.sheet] ?? []).find(({ anchor }) => anchor.row === cell.row && anchor.col === cell.col);
  if (spill === undefined) return [cell];
  const { top, left, bottom, right } = spill.area;
  return Array.from({ length: (bottom - top + 1) * (right - left + 1) }, (_, k) => ({
    sheet: cell.sheet,
    row: top + Math.floor(k / (right - left + 1)),
    col: left + (k % (right - left + 1)),
  }));
}

/** The formula cells and, asked for one at a time, each one's readers among them by position in `formulas`. */
function formulaGraph(workbook: Workbook): { formulas: FormulaCell[]; readersAt: (index: number) => number[]; readersOf: (place: Place) => FormulaCell[] } {
  const { formulas, readersOf } = formulaReaders(workbook);
  const position = new Map(formulas.map((cell, index) => [keyOf(cell), index]));
  const readersAt = (index: number): number[] => {
    const cell = formulas[index];
    if (cell === undefined) return [];
    const found = resultCells(workbook, cell).flatMap((place) => readersOf(place).map((reader) => position.get(keyOf(reader)) ?? -1));
    return [...new Set(found)].filter((reader) => reader >= 0).toSorted((a, b) => a - b);
  };
  return { formulas, readersAt, readersOf };
}

/** For each ordered pair of sheets, how many formulas on one name the other. */
function sheetLinks(workbook: Workbook, formulas: FormulaCell[]): SheetLink[] {
  const counts = new Map<string, SheetLink>();
  formulas.forEach((cell) => {
    const named = new Set(cell.areas.map((area) => sheetIndex(workbook, area.sheet)).filter((sheet) => sheet >= 0 && sheet !== cell.sheet));
    named.forEach((from) => {
      const key = `${from}:${cell.sheet}`;
      const link = counts.get(key) ?? { from, to: cell.sheet, formulas: 0 };
      link.formulas += 1;
      counts.set(key, link);
    });
  });
  return [...counts.values()].toSorted((a, b) => a.from - b.from || a.to - b.to);
}

/** What a non-blank cell is, given whether some other formula reads it. */
function roleOf(workbook: Workbook, place: Place, read: boolean): CellRole {
  const isFormula = formulaIn(workbook.sheets[place.sheet]?.data[place.row]?.[place.col]) !== null;
  if (isFormula) return read ? "calculation" : "output";
  if (read) return "input";
  return typeof calculatedAt(workbook, place.sheet, place.row, place.col) === "string" ? "label" : "unused";
}

/** The non-blank stored cells of a sheet, in reading order. */
const storedCells = (workbook: Workbook, sheet: number): Place[] =>
  (workbook.sheets[sheet]?.data ?? []).flatMap((cells, row) => (cells ?? []).flatMap((cell, col) => (isBlankStored(cell) ? [] : [{ sheet, row, col }])));

const noRoles = (): Record<CellRole, Place[]> => ({ input: [], calculation: [], output: [], unused: [], label: [] });

/** One sheet's cells by role; `readBy` gives the formulas reading a value cell, `formulaRead` whether another formula reads a formula cell. */
function sheetStructure(workbook: Workbook, sheet: number, readBy: (place: Place) => FormulaCell[], formulaRead: Map<string, boolean>): SheetStructure {
  const roles = noRoles();
  storedCells(workbook, sheet).forEach((place) => {
    const read = formulaRead.get(keyOf(place)) ?? readBy(place).length > 0;
    roles[roleOf(workbook, place, read)].push(place);
  });
  const dynamic = roles.calculation.concat(roles.output).filter((place) => {
    const formula = formulaIn(workbook.sheets[sheet]?.data[place.row]?.[place.col]) ?? "=";
    return readsDynamically(workbook.formulaWritten(sheet, place.row, place.col, formula));
  });
  return { sheet, roles, dynamic: dynamic.toSorted((a, b) => a.row - b.row || a.col - b.col) };
}

/** The structure of the sheets `sheets` (indices), with the links and loops of the whole workbook. */
export function workbookStructure(workbook: Workbook, sheets: readonly number[]): WorkbookStructure {
  const { formulas, readersAt, readersOf } = formulaGraph(workbook);
  const formulaRead = new Map(formulas.map((cell, index) => [keyOf(cell), readersAt(index).some((reader) => reader !== index)]));
  const links = sheetLinks(workbook, formulas);
  const loops = nodesOnLoops(formulas.length, readersAt);
  const looped = formulas.filter((_, index) => loops.has(index)).map(({ sheet, row, col }) => ({ sheet, row, col }));
  return {
    sheets: sheets.map((sheet) => sheetStructure(workbook, sheet, readersOf, formulaRead)),
    links,
    order: linkOrder(workbook.sheets.length, links),
    looped,
  };
}
