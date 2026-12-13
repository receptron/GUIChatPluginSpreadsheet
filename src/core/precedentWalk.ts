// The input cells a result rests on, through any number of formulas: the walk up that `dependents`
// walks down. Excel's Trace Precedents draws the same chain as arrows, one level a click.

import { calculateSheet } from "agentcalc/internal/index";
import { calculateWith } from "agentcalc/internal/customFunctions";
import type { SpillArea } from "agentcalc/internal/spillAreas";
import type { Place } from "./dependentCells";
import { referencedAreas, type CellArea } from "./errorOrigins";
import { clippedArea } from "./explainCells";
import { calculatedAt, formulaIn, sheetIndex, type Workbook } from "./workbookCells";
import { isBlankStored } from "./blankStored";

/** The walk stops once it has found this many formula cells, so a reply costs no more for a result the whole workbook feeds. */
export const PRECEDENTS_TRACED = 1_000;

/** One cell read, holding a value or blank. */
interface CellInput {
  kind: "cell";
  place: Place;
  /** The first formula cell found reading it. */
  readBy: Place;
}

/** A range read whole, as Excel boxes it: its cells holding values or blank are inputs, its formula cells are walked through. */
export interface RangeInput {
  kind: "range";
  sheet: number;
  area: CellArea;
  readBy: Place;
  /** The cells holding a value or blank, within the sheet's calculated data. */
  values: Place[];
  /** The blank cells past the sheet's calculated data, counted without a place each. */
  blanksPast: number;
  /** How many of its cells hold a formula or a table's spilled value. */
  formulas: number;
}

export type PrecedentInput = CellInput | RangeInput;

export interface Precedents {
  inputs: PrecedentInput[];
  /** The formula cells walked through, in the order found, the start left out. */
  formulas: Place[];
  /** The formula cells calling INDIRECT or OFFSET, whose chosen cells are not followed. */
  dynamic: Place[];
  /** One loop of formula cells reading each other round, its first cell repeated at its end; empty when none. */
  loop: Place[];
  stopped: boolean;
}

/** The formula a table's spilled cell came from, or null for any other cell. */
export type SpilledFrom = (place: Place) => Place | null;

const keyOf = ({ sheet, row, col }: Place): string => `${sheet}:${row}:${col}`;

const readingOrder = (a: Place, b: Place): number => a.sheet - b.sheet || a.row - b.row || a.col - b.col;

const inside = (area: { top: number; left: number; bottom: number; right: number }, { row, col }: Place): boolean =>
  area.top <= row && row <= area.bottom && area.left <= col && col <= area.right;

/** Each sheet's spilled tables, calculated once and only when a walk first meets a blank-stored cell inside the calculated data. */
export function spillLookup(workbook: Workbook): SpilledFrom {
  const memo: { spills?: SpillArea[][] } = {};
  const spillsOf = (): SpillArea[][] =>
    (memo.spills ??= calculateWith(workbook.functions, () =>
      workbook.engineSheets.map((sheet) => calculateSheet(sheet, workbook.engineSheets, { skipFormatting: true }).spills ?? []),
    ));
  return (place) => {
    const value = calculatedAt(workbook, place.sheet, place.row, place.col);
    // A table may spill "" or a blank into a cell, so only a cell past the calculated data is surely not spilled.
    if (value === undefined || !isBlankStored(workbook.sheets[place.sheet]?.data[place.row]?.[place.col])) return null;
    const spill = (spillsOf()[place.sheet] ?? []).find(({ anchor, area }) => inside(area, place) && (anchor.row !== place.row || anchor.col !== place.col));
    return spill === undefined ? null : { sheet: place.sheet, row: spill.anchor.row, col: spill.anchor.col };
  };
}

/** What the walk carries from level to level. */
interface WalkState {
  workbook: Workbook;
  spilledFrom: SpilledFrom;
  found: Map<string, Place>;
  /** Each formula cell walked, by key, with the keys of the formula cells it reads. */
  reads: Map<string, string[]>;
  inputs: PrecedentInput[];
  inputKeys: Set<string>;
  dynamic: Place[];
  /** How many formula cells `found` may hold: PRECEDENTS_TRACED, and the start's own formula. */
  room: number;
  /** Whether a formula cell read was left out because `found` was full. */
  cut: boolean;
}

/** A formula cell, or the formula a spilled cell came from; null for a cell holding a value or blank. */
function formulaBehind(state: WalkState, place: Place): Place | null {
  if (formulaIn(state.workbook.sheets[place.sheet]?.data[place.row]?.[place.col]) !== null) return place;
  return state.spilledFrom(place);
}

const span = (first: number, last: number): number[] => (last < first ? [] : Array.from({ length: last - first + 1 }, (_, offset) => first + offset));

/** The places of an area within its sheet's calculated data, along each row and then down. */
function placesWithinData(workbook: Workbook, sheet: number, area: CellArea): Place[] {
  const rows = workbook.calculated[sheet] ?? [];
  return span(area.top, Math.min(area.bottom, rows.length - 1)).flatMap((row) =>
    span(area.left, Math.min(area.right, (rows[row]?.length ?? 0) - 1)).map((col) => ({ sheet, row, col })),
  );
}

const cellCount = (area: CellArea): number => (area.bottom - area.top + 1) * (area.right - area.left + 1);

/** A range read: listed as one input when it holds a cell with a value or blank; its formulas, to walk through. */
function rangeRead(state: WalkState, readBy: Place, sheet: number, area: CellArea): Place[] {
  const within = placesWithinData(state.workbook, sheet, area);
  const behind = within.map((place) => formulaBehind(state, place));
  const values = within.filter((_, index) => behind[index] === null);
  const formulas = behind.filter((place): place is Place => place !== null);
  const blanksPast = cellCount(area) - within.length;
  const key = JSON.stringify([sheet, area.top, area.left, area.bottom, area.right]);
  if ((values.length > 0 || blanksPast > 0) && !state.inputKeys.has(key)) {
    state.inputKeys.add(key);
    state.inputs.push({ kind: "range", sheet, area, readBy, values, blanksPast, formulas: formulas.length });
  }
  return formulas;
}

/** A single cell read: an input when it holds a value or blank, else the formula to walk through. */
function cellRead(state: WalkState, readBy: Place, place: Place): Place[] {
  const behind = formulaBehind(state, place);
  if (behind !== null) return [behind];
  if (!state.inputKeys.has(keyOf(place))) {
    state.inputKeys.add(keyOf(place));
    state.inputs.push({ kind: "cell", place, readBy });
  }
  return [];
}

/** The formula cells one area a formula names leads to; its inputs join the state's. An area on no sheet leads nowhere. */
function areaRead(state: WalkState, readBy: Place, area: CellArea): Place[] {
  const sheet = sheetIndex(state.workbook, area.sheet);
  const name = state.workbook.sheets[sheet]?.name;
  if (name === undefined) return [];
  const clipped = clippedArea(state.workbook, sheet, { ...area, sheet: name });
  if (clipped.top === clipped.bottom && clipped.left === clipped.right) return cellRead(state, readBy, { sheet, row: clipped.top, col: clipped.left });
  return rangeRead(state, readBy, sheet, clipped);
}

// Either function, also behind a prefix such as `_xlfn.`; string literals are taken out first.
const DYNAMIC_CALL = /(?<![\p{L}\p{N}_])(?:INDIRECT|OFFSET)\s*\(/iu;
const withoutStrings = (formula: string): string => formula.replace(/"(?:[^"]|"")*(?:"|$)/g, '""');

/** Whether a formula, as the engine reads it, calls INDIRECT or OFFSET: what it reads is known only when calculated. */
export const readsDynamically = (written: string): boolean => DYNAMIC_CALL.test(withoutStrings(written));

/** The formula cells one formula cell reads, directly or as the source of a spilled cell. */
function formulasRead(state: WalkState, formulaCell: Place): Place[] {
  const { workbook } = state;
  const formula = formulaIn(workbook.sheets[formulaCell.sheet]?.data[formulaCell.row]?.[formulaCell.col]) ?? "=";
  const written = workbook.formulaWritten(formulaCell.sheet, formulaCell.row, formulaCell.col, formula);
  if (readsDynamically(written)) state.dynamic.push(formulaCell);
  const ownSheet = workbook.sheets[formulaCell.sheet]?.name ?? "";
  const sheetNames = workbook.sheets.map((sheet) => sheet.name);
  return referencedAreas(written, ownSheet, sheetNames).flatMap((area) => areaRead(state, formulaCell, area));
}

/** The formula cells read by `formulaCell` that were not found before; `found` gains them. */
function newlyFound(state: WalkState, formulaCell: Place): Place[] {
  const read = formulasRead(state, formulaCell);
  state.reads.set(keyOf(formulaCell), read.map(keyOf));
  return read.filter((place) => {
    if (state.found.has(keyOf(place))) return false;
    if (state.found.size >= state.room) {
      state.cut = true;
      return false;
    }
    state.found.set(keyOf(place), place);
    return true;
  });
}

/** Walks up level by level until a level finds no formula cell; `found` never holds more than `room`, so a
 *  range of thousands of formulas costs no more than the bound. */
function walkUp(state: WalkState, level: Place[]): void {
  if (level.length === 0) return;
  const next = level.flatMap((formulaCell) => newlyFound(state, formulaCell));
  walkUp(state, next.toSorted(readingOrder));
}

/** One loop among the formula cells walked, reached from `start`, as keys with its first repeated at its end; empty when none. */
export function loopFrom(reads: ReadonlyMap<string, readonly string[]>, start: string): string[] {
  const marks = new Map<string, "open" | "done">();
  const path: string[] = [];
  const visit = (key: string): string[] => {
    if (marks.get(key) === "done") return [];
    if (marks.get(key) === "open") return [...path.slice(path.indexOf(key)), key];
    marks.set(key, "open");
    path.push(key);
    const loop = (reads.get(key) ?? []).reduce<string[]>((found, next) => (found.length > 0 ? found : visit(next)), []);
    path.pop();
    marks.set(key, "done");
    return loop;
  };
  return visit(start);
}

/** The precedents of `start`: for a formula cell, or a cell a formula's table spilled into, the inputs
 *  it rests on and the formula cells between; for a cell holding a value or blank, none. */
export function precedentsOf(workbook: Workbook, start: Place, spilledFrom: SpilledFrom = spillLookup(workbook)): Precedents {
  const state: WalkState = { workbook, spilledFrom, found: new Map(), reads: new Map(), inputs: [], inputKeys: new Set(), dynamic: [], room: 0, cut: false };
  const first = formulaBehind(state, start);
  if (first === null) return { inputs: [], formulas: [], dynamic: [], loop: [], stopped: false };
  state.room = PRECEDENTS_TRACED + (keyOf(first) === keyOf(start) ? 1 : 0);
  state.found.set(keyOf(first), first);
  walkUp(state, [first]);
  const loop = loopFrom(state.reads, keyOf(first)).flatMap((key) => state.found.get(key) ?? []);
  const formulas = [...state.found.values()].filter((place) => keyOf(place) !== keyOf(start));
  return { inputs: state.inputs, formulas, dynamic: state.dynamic, loop, stopped: state.cut };
}
