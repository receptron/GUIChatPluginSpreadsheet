// Tornado sensitivity, for the agent asking what drives a result: every input the result rests on
// (the walk of `precedents`) holding a number is moved down and up in turn, the others held, on a copy
// of the workbook, and the inputs are ranked by how far the result moves. The workbook is never changed.

import { NO_CUSTOM_FUNCTIONS, type CustomFunctionSet } from "agentcalc/internal/customFunctions";
import type { TornadoInput, TornadoRequest } from "./askedTornado";
import { valueText } from "./explainText";
import { precedentsOf, type Precedents } from "./precedentWalk";
import { rankedRuns, relativeEnds, type RankedRun, type TornadoRun } from "./tornadoRanking";
import { calculatedAt, enteredAt, formulaIn, locateCell, type NamedCell, type Workbook } from "./workbookCells";
import { answeredRequests, changingCellProblem, fullName, requestsNote, sameCell, valuesAfter } from "./whatIfValues";
import type { SpreadsheetSheet } from "./types";

/** How many tornadoes one reply runs; the rest are counted. */
export const TORNADO_REQUESTS = 3;
/** Each tornado's bounds: inputs moved, rows listed, and time. */
export const TORNADO_LIMITS = { inputs: 40, listed: 15, timeMs: 2_000 } as const;
/** How far each input is moved either way when the request gives no change: ten per cent. */
export const TORNADO_DEFAULT_CHANGE = 0.1;

/** An input to move: its cell, its value now, and the two values written in turn. */
interface Planned {
  cell: NamedCell;
  base: number;
  low: number;
  high: number;
}

const namedAt = (workbook: Workbook, sheet: number, row: number, col: number): NamedCell => ({ sheet, row, col, ownSheet: workbook.sheets[sheet]?.name ?? "" });

/** The cells the output rests on, alone or inside a range read whole, each once, in the order found. */
function inputCells(workbook: Workbook, found: Precedents): NamedCell[] {
  const places = found.inputs.flatMap((input) => (input.kind === "cell" ? [input.place] : input.values));
  const seen = new Set<string>();
  return places.flatMap(({ sheet, row, col }) => {
    const key = `${sheet}:${row}:${col}`;
    if (seen.has(key)) return [];
    seen.add(key);
    return [namedAt(workbook, sheet, row, col)];
  });
}

const numberAt = (workbook: Workbook, cell: NamedCell): number | null => {
  const entered = enteredAt(workbook, cell);
  return typeof entered === "number" ? entered : null;
};

/** What a tornado moves, in the order the walk found the inputs and then the given cells it did not find: each
 *  given input to its own ends, each other holding a number other than 0 by the relative change; the inputs at 0,
 *  which a relative change cannot move; and how many hold no number. */
interface Plan {
  planned: Planned[];
  atZero: NamedCell[];
  noNumber: number;
}

type Given = { cell: NamedCell; input: TornadoInput }[];

/** One cell's move: to its own ends when given (the first given for it), else by the relative change; "zero" at 0, "none" without a number. */
function moveOf(workbook: Workbook, cell: NamedCell, given: Given, change: number): Planned | "zero" | "none" {
  const own = given.find((each) => sameCell(each.cell, cell));
  const base = numberAt(workbook, cell);
  if (own !== undefined) return { cell, base: base ?? 0, low: own.input.low, high: own.input.high };
  if (base === null) return "none";
  if (base === 0) return "zero";
  const { low, high } = relativeEnds(base, change);
  return { cell, base, low, high };
}

function planOf(workbook: Workbook, cells: NamedCell[], given: Given, change: number): Plan {
  const unfound = given
    .map(({ cell }) => cell)
    .filter((cell, index, all) => !cells.some((each) => sameCell(each, cell)) && all.findIndex((each) => sameCell(each, cell)) === index);
  const moves = [...cells, ...unfound].map((cell) => ({ cell, move: moveOf(workbook, cell, given, change) }));
  return {
    planned: moves.flatMap(({ move }) => (typeof move === "string" ? [] : [move])),
    atZero: moves.filter(({ move }) => move === "zero").map(({ cell }) => cell),
    noNumber: moves.filter(({ move }) => move === "none").length,
  };
}

/** Each planned input's run, until the input bound or the time limit; how many were left. */
function runsOf(workbook: Workbook, output: NamedCell, planned: Planned[], now: () => number): { runs: TornadoRun<Planned>[]; left: number } {
  const started = now();
  const runs: TornadoRun<Planned>[] = [];
  planned.slice(0, TORNADO_LIMITS.inputs).every((input) => {
    if (now() - started >= TORNADO_LIMITS.timeMs) return false;
    const [atLow] = valuesAfter(workbook, [{ cell: input.cell, value: input.low }], [output]);
    const [atHigh] = valuesAfter(workbook, [{ cell: input.cell, value: input.high }], [output]);
    runs.push({ input, low: input.low, high: input.high, atLow, atHigh });
    return true;
  });
  return { runs, left: planned.length - runs.length };
}

/** Excel shows at most this many significant digits; a swing's last bits of rounding are not news. */
const SHOWN_DIGITS = 15;

/** A value as the reply shows it, a number to SHOWN_DIGITS significant digits: `14.44`, not `14.440000000000001`. */
export const shown = (value: unknown): string =>
  valueText(typeof value === "number" && Number.isFinite(value) ? Number(value.toPrecision(SHOWN_DIGITS)) : value);

/** `Inputs!B1 = 100: 90 gives 3500, 110 gives 4500; swing 1000`. */
function runLine(workbook: Workbook, run: RankedRun<Planned>): string {
  const ends = `${shown(run.low)} gives ${shown(run.atLow)}, ${shown(run.high)} gives ${shown(run.atHigh)}`;
  const swing = run.swing === null ? "no swing measured: the result is not a number at both" : `swing ${shown(run.swing)}`;
  return `${fullName(workbook, run.input.cell)} = ${shown(run.input.base)}: ${ends}; ${swing}`;
}

/** The lines after the ranked rows: rows not listed, inputs not moved and why, and where the walk stopped. */
function noteLines(workbook: Workbook, ranked: number, plan: Plan, left: number, found: Precedents): string[] {
  const names = (cells: NamedCell[]): string =>
    cells
      .slice(0, TORNADO_LIMITS.listed)
      .map((cell) => fullName(workbook, cell))
      .join(", ");
  return [
    ranked > TORNADO_LIMITS.listed ? `${ranked - TORNADO_LIMITS.listed} more input(s) with smaller swings not listed` : "",
    left > 0 ? `${left} input(s) not moved: at most ${TORNADO_LIMITS.inputs} a tornado, within ${TORNADO_LIMITS.timeMs} ms` : "",
    plan.atZero.length > 0 ? `at 0, so a relative change does not move them: ${names(plan.atZero)}; give each a "low" and "high" in "inputs"` : "",
    plan.noNumber > 0 ? `${plan.noNumber} input cell(s) holding text, a logical or nothing not moved` : "",
    found.dynamic.length > 0 ? `cells INDIRECT or OFFSET choose are not found; give them in "inputs"` : "",
    found.stopped ? "the walk up to the inputs stopped at its limit, so inputs past it are not moved" : "",
  ].filter((line) => line !== "");
}

/** Why the output cannot be ranked, or null. */
function outputProblem(workbook: Workbook, output: NamedCell): string | null {
  const name = fullName(workbook, output);
  if (formulaIn(workbook.sheets[output.sheet]?.data[output.row]?.[output.col]) === null) return `${name} holds no formula, so no input moves it`;
  const value = calculatedAt(workbook, output.sheet, output.row, output.col);
  return typeof value === "number" && Number.isFinite(value) ? null : `${name} is ${valueText(value)}, not a number`;
}

/** The given inputs found, or the sentence saying why one cannot be moved. */
function givenInputs(workbook: Workbook, output: NamedCell, inputs: TornadoInput[]): Given | string {
  const located = inputs.map((input) => ({ cell: locateCell(workbook, input.cell), input }));
  const missing = located.find(({ cell }) => typeof cell === "string");
  if (missing !== undefined && typeof missing.cell === "string") return missing.cell;
  const cells = located.flatMap(({ cell, input }) => (typeof cell === "string" ? [] : [{ cell, input }]));
  const same = cells.find(({ cell }) => sameCell(cell, output));
  if (same !== undefined) return `${fullName(workbook, output)} is both the result and an input`;
  return cells.map(({ cell }) => changingCellProblem(workbook, cell, "a tornado")).find((problem) => problem !== null) ?? cells;
}

/** One tornado's text: a heading, its rows ranked by swing, and what it left out. */
function tornadoOne(workbook: Workbook, request: TornadoRequest, now: () => number): string {
  const output = locateCell(workbook, request.cell);
  if (typeof output === "string") return `Tornado: ${output}`;
  const refused = outputProblem(workbook, output);
  const given = refused === null ? givenInputs(workbook, output, request.inputs ?? []) : refused;
  if (typeof given === "string") return `Tornado not run: ${given}.`;
  const change = request.change ?? TORNADO_DEFAULT_CHANGE;
  const found = precedentsOf(workbook, output);
  const plan = planOf(workbook, inputCells(workbook, found), given, change);
  const { runs, left } = runsOf(workbook, output, plan.planned, now);
  const ranked = rankedRuns(runs);
  const rows = ranked.slice(0, TORNADO_LIMITS.listed).map((run) => `\n  - ${runLine(workbook, run)}`);
  const notes = noteLines(workbook, ranked.length, plan, left, found).map((line) => `\n  - ${line}`);
  const head = `Tornado of ${fullName(workbook, output)} = ${shown(calculatedAt(workbook, output.sheet, output.row, output.col))}, each input moved ${shown(change * 100)}% down and up in turn (or to the low and high given), the others held, largest swing first; the workbook is unchanged:`;
  return rows.length === 0 ? `${head}\n  - no input holding a number other than 0 was found${notes.join("")}` : `${head}${rows.join("")}${notes.join("")}`;
}

/** Each tornado asked for, at most TORNADO_REQUESTS of them. `now` is the clock the time limit reads. */
export const tornadoCells = (
  sheets: SpreadsheetSheet[],
  requests: TornadoRequest[],
  functions: CustomFunctionSet = NO_CUSTOM_FUNCTIONS,
  now: () => number = Date.now,
): string[] =>
  answeredRequests(sheets, requests, functions, { limit: TORNADO_REQUESTS, noun: "tornado(es)" }, (workbook, request) => tornadoOne(workbook, request, now));

/** The text a reply carries about them, or "" when none were asked for. */
export const tornadoCellsNote = (lines: string[]): string => requestsNote("Tornadoes asked for", lines);
