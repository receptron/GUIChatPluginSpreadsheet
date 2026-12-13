// Excel's "formulas inconsistent with other formulas in the region": a cell whose neighbours along a
// row or column agree on one pattern (the same R1C1 formula) that the cell does not follow. A formula
// linked to those neighbours is left out: a total reading them, or an opening balance they build on. A
// number typed inside the pattern is a break, as is a formula writing a number where it reads a cell. Pure.

import { formulaTokens, isWhitespace, type FormulaToken } from "agentcalc/internal/formulaTokens";
import { EXCEL_COLUMNS } from "agentcalc/internal/excelGrid";
import type { AuditCells } from "./auditCells";
import { areasOnSheet, holdsCell, type ReferencedArea } from "./formulaAreas";
import { sameSheetName } from "agentcalc/internal/sheetNames";
import { copiedFormula, patternKey, type GridCell } from "./formulaPattern";

type BreakKind = "inconsistent" | "number in formula" | "typed number";

export interface PatternBreak {
  cell: GridCell;
  kind: BreakKind;
  /** The formula, or the number typed, as written. */
  written: string;
  /** The pattern's formula copied into the cell. */
  expected: string;
  /** The neighbours whose pattern the cell departs from. */
  pattern: readonly [GridCell, GridCell];
}

const AXES: readonly GridCell[] = [
  { row: 1, col: 0 },
  { row: 0, col: 1 },
];

const step = (cell: GridCell, axis: GridCell, by: number): GridCell => ({ row: cell.row + axis.row * by, col: cell.col + axis.col * by });

/** The cells' formulas with each one's R1C1 key, worked out once per cell. */
interface KeyedCells extends AuditCells {
  keyAt: (cell: GridCell) => string | null;
}

/** One number per cell of Excel's grid, to key a map by. */
const cellNumber = ({ row, col }: GridCell): number => row * EXCEL_COLUMNS + col;

function keyed(cells: AuditCells): KeyedCells {
  const keys = new Map<number, string | null>();
  const keyAt = (cell: GridCell): string | null => {
    const name = cellNumber(cell);
    if (!keys.has(name)) {
      const formula = cells.formulaAt(cell);
      keys.set(name, formula === null ? null : patternKey(formula, cell));
    }
    return keys.get(name) ?? null;
  };
  return { ...cells, keyAt };
}

/** Whether the two cells hold formulas of one pattern. */
function agree(cells: KeyedCells, first: GridCell, second: GridCell): boolean {
  const key = cells.keyAt(first);
  return key !== null && key === cells.keyAt(second);
}

/** The pairs of neighbours along `axis` that agree on a pattern around `at`: one on each side, and, unless
 *  `bothSidesOnly`, two on either side, for a cell at the end of a run. */
function agreeingPairs(cells: KeyedCells, at: GridCell, axis: GridCell, bothSidesOnly: boolean): (readonly [GridCell, GridCell])[] {
  const [before, after] = [step(at, axis, -1), step(at, axis, 1)];
  const sides: (readonly [GridCell, GridCell])[] = [
    [before, after],
    [before, step(at, axis, -2)],
    [after, step(at, axis, 2)],
  ];
  return sides.slice(0, bothSidesOnly ? 1 : sides.length).filter(([first, second]) => agree(cells, first, second));
}

const solid = (formula: string): FormulaToken[] => formulaTokens(formula).filter((token) => !isWhitespace(token));
const CELL_WORD = /^\$?[A-Z]{1,3}\$?\d+$/i;

/** Whether `formula` is `expected` with one or more cell references written as numbers. */
function writesNumberForCell(formula: string, expected: string): boolean {
  const [written, wanted] = [solid(formula), solid(expected)];
  if (written.length !== wanted.length) return false;
  const differing = written.flatMap((token, index) => {
    const want = wanted[index];
    return want === undefined || token.text.toUpperCase() === want.text.toUpperCase() ? [] : [{ token, want }];
  });
  return differing.length > 0 && differing.every(({ token, want }) => token.kind === "number" && want.kind === "word" && CELL_WORD.test(want.text));
}

/** Whether the formula at `at` has the pattern of a formula beside it along `axis`: it belongs to a run, not against one. */
function inRun(cells: KeyedCells, at: GridCell, axis: GridCell): boolean {
  const key = cells.keyAt(at);
  return key !== null && (key === cells.keyAt(step(at, axis, -1)) || key === cells.keyAt(step(at, axis, 1)));
}

/** Whether `formula`, on sheet `sheetName`, reads any of `targets` there. */
const reads = (formula: string, sheetName: string, targets: readonly GridCell[]): boolean =>
  areasOnSheet(formula, sheetName).some((area) => area.sheet === null && targets.some((cell) => holdsCell(area, cell.row, cell.col)));

const sameSheet = (a: ReferencedArea, b: ReferencedArea): boolean =>
  a.sheet === null || b.sheet === null ? a.sheet === b.sheet : sameSheetName(a.sheet, b.sheet);
const covers = (outer: ReferencedArea, inner: ReferencedArea): boolean =>
  !outer.single && sameSheet(outer, inner) && outer.top <= inner.top && outer.left <= inner.left && outer.bottom >= inner.bottom && outer.right >= inner.right;

/** Whether `formula`'s ranges take in everything the pattern formulas read: a total of the same inputs (=SUM(A1:C3) under row sums). */
function totalsTheirInputs(formula: string, sheetName: string, patternFormulas: readonly string[]): boolean {
  const [own, theirs] = [areasOnSheet(formula, sheetName), patternFormulas.flatMap((each) => areasOnSheet(each, sheetName))];
  return theirs.length > 0 && theirs.every((inner) => own.some((outer) => covers(outer, inner)));
}

/** Whether the formula at `at` reads the pattern's cells or the inputs they read, or they read it. */
function linked(cells: AuditCells, at: GridCell, formula: string, pattern: readonly GridCell[]): boolean {
  const patternFormulas = pattern.map((cell) => cells.formulaAt(cell) ?? "");
  const sheet = cells.sheetName;
  return reads(formula, sheet, pattern) || patternFormulas.some((each) => reads(each, sheet, [at])) || totalsTheirInputs(formula, sheet, patternFormulas);
}

/** The break at `at` against the patterns its neighbours agree on along `axis`, or null when it follows one of them. */
function breakAlong(cells: KeyedCells, at: GridCell, axis: GridCell): PatternBreak | null {
  // A number typed at the end of a run is more often a total or an input than an override.
  const typed = cells.typedNumberAt(at);
  if (typed === null && inRun(cells, at, axis)) return null;
  const pairs = agreeingPairs(cells, at, axis, typed !== null);
  const [pattern] = pairs;
  const patternFormula = pattern === undefined ? null : cells.formulaAt(pattern[0]);
  if (pattern === undefined || patternFormula === null) return null;
  const expected = copiedFormula(patternFormula, pattern[0], at);
  if (typed !== null) return { cell: at, kind: "typed number", written: String(typed), expected, pattern };
  const formula = cells.formulaAt(at);
  if (formula === null || pairs.some(([first]) => cells.keyAt(first) === cells.keyAt(at))) return null;
  if (linked(cells, at, formula, pattern)) return null;
  return { cell: at, kind: writesNumberForCell(formula, expected) ? "number in formula" : "inconsistent", written: formula, expected, pattern };
}

/** The cells to check: every formula cell, and every typed number beside one. */
function candidates(cells: AuditCells): GridCell[] {
  const seen = new Set<number>();
  const besides = cells.formulaCells.flatMap((cell) => AXES.flatMap((axis) => [step(cell, axis, -1), step(cell, axis, 1)]));
  return [...cells.formulaCells, ...besides].filter((cell) => {
    const key = cellNumber(cell);
    const fresh = cell.row >= 0 && cell.col >= 0 && !seen.has(key) && (cells.formulaAt(cell) !== null || cells.typedNumberAt(cell) !== null);
    seen.add(key);
    return fresh;
  });
}

const reading = (a: GridCell, b: GridCell): number => a.row - b.row || a.col - b.col;

/** Every cell that breaks the pattern of its row or column, in reading order, each once (its column checked first). */
export function patternBreaks(cells: AuditCells): PatternBreak[] {
  const withKeys = keyed(cells);
  return candidates(cells)
    .toSorted(reading)
    .flatMap((at) => {
      const found = AXES.map((axis) => breakAlong(withKeys, at, axis)).find((each) => each !== null);
      return found === undefined || found === null ? [] : [found];
    });
}
