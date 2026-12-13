// Monte Carlo simulation, for the agent asking how likely a result is to fall below or above a value: each
// input takes a draw from its distribution in every trial, the workbook is recalculated on a copy (tornado's
// path), and each result's spread, percentiles, shares beyond thresholds and correlation with each input are
// reported. The workbook is never changed.

import { NO_CUSTOM_FUNCTIONS, type CustomFunctionSet } from "agentcalc/internal/customFunctions";
import type { SimulationRequest } from "./askedSimulations";
import { valueText } from "./explainText";
import { resultSummary, type ResultSummary } from "./simulationSummary";
import type { Distribution } from "agentcalc/internal/functions/numpy-legacy-draws-math";
import { simulationDraws } from "./simulationDraws";
import type { AskedDistribution } from "./simulationFamilyFields";
import { sourceNumbers } from "./simulationSource";
import { correlatedDraws, correlatedInputs, correlationsText, inconsistency, inputPairs, type InputPair } from "./simulationCorrelations";
import { shown } from "./tornadoCells";
import { locateCell, formulaIn, type NamedCell, type Workbook } from "./workbookCells";
import { answeredRequests, changingCellProblem, fullName, requestsNote, sameCell, valuesAfter, withValues } from "./whatIfValues";
import { unmetered, type WorkMeter } from "agentcalc/internal/workMeter";
import type { SpreadsheetSheet } from "./types";

/** How many simulations one reply runs; the rest are counted. */
export const SIMULATE_REQUESTS = 2;
/** The work one simulation may do, counted rather than timed: trials × cells in the workbook. */
export const SIMULATION_CELL_CALCULATIONS = 200_000;
/** How many kinds of value that is not a number one result's line names. */
const OTHER_KINDS_LISTED = 3;

/** The cells one simulation reads and writes, found in the workbook. */
interface Located {
  results: NamedCell[];
  inputs: { cell: NamedCell; given: Distribution }[];
}

const located = (workbook: Workbook, written: string[]): NamedCell[] | string => {
  const cells = written.map((each) => locateCell(workbook, each));
  return cells.find((cell): cell is string => typeof cell === "string") ?? cells.filter((cell): cell is NamedCell => typeof cell !== "string");
};

/** Why an input cannot be drawn into: a formula or text there, a result, or a cell given twice; null when it can. */
function inputProblem(workbook: Workbook, results: NamedCell[], inputs: NamedCell[], at: number): string | null {
  const cell = inputs[at];
  if (cell === undefined) return null;
  if (results.some((result) => sameCell(result, cell))) return `${fullName(workbook, cell)} is both a result and an input`;
  if (inputs.findIndex((each) => sameCell(each, cell)) !== at) return `${fullName(workbook, cell)} is given as an input twice`;
  return changingCellProblem(workbook, cell, "a simulation");
}

/** The distribution an input draws from, a range's numbers read in; or why the range gives none. */
function drawable(workbook: Workbook, given: AskedDistribution): Distribution | string {
  if (given.distribution !== "empirical") return given;
  const values = sourceNumbers(workbook, given.source);
  return typeof values === "string" ? values : { distribution: "empirical", values };
}

/** The cells found, or the sentence saying why the simulation cannot run. */
function locate(workbook: Workbook, request: SimulationRequest): Located | string {
  const results = located(workbook, request.cells);
  const inputs = located(
    workbook,
    request.inputs.map((input) => input.cell),
  );
  if (typeof results === "string") return results;
  if (typeof inputs === "string") return inputs;
  const noFormula = results.find((cell) => formulaIn(workbook.sheets[cell.sheet]?.data[cell.row]?.[cell.col]) === null);
  if (noFormula !== undefined) return `${fullName(workbook, noFormula)} holds no formula, so no input moves it`;
  const problem = inputs.map((_cell, at) => inputProblem(workbook, results, inputs, at)).find((each) => each !== null);
  if (problem !== undefined && problem !== null) return problem;
  return withDistributions(workbook, request, results, inputs);
}

/** The cells found, each input with what it draws from, or why a range gives nothing to draw. */
function withDistributions(workbook: Workbook, request: SimulationRequest, results: NamedCell[], inputs: NamedCell[]): Located | string {
  const drawn = request.inputs.map(({ given }) => drawable(workbook, given));
  const sourceProblem = drawn.find((given): given is string => typeof given === "string");
  if (sourceProblem !== undefined) return sourceProblem;
  return {
    results,
    inputs: drawn.flatMap((given, at) => (inputs[at] === undefined || typeof given === "string" ? [] : [{ cell: inputs[at], given }])),
  };
}

/** The cells one trial recalculates: every cell stored once the inputs are written, as a trial's copy holds them, at least one. */
function trialCells(workbook: Workbook, cells: Located): number {
  const written = withValues(
    workbook.engineSheets,
    cells.inputs.map(({ cell }) => ({ cell, value: 0 })),
  );
  return Math.max(
    1,
    written.reduce((sum, sheet) => sum + sheet.data.reduce((stored, row) => stored + (row?.length ?? 0), 0), 0),
  );
}

/** Each trial's result values: draw `trial` of every input written into a copy, each recalculation told to `meter`. */
function trialValues(workbook: Workbook, cells: Located, draws: number[][], trials: number, meter: WorkMeter): unknown[][] {
  const size = trialCells(workbook, cells);
  return Array.from({ length: trials }, (_trial, trial) => {
    meter(size);
    const written = cells.inputs.map(({ cell }, input) => ({ cell, value: draws[input]?.[trial] ?? 0 }));
    return valuesAfter(workbook, written, cells.results);
  });
}

/** `0.2554` for a share, `mean 2860.32, sd 1185.42; 5%: 1031.55, …; below 2000: 0.2554`. */
function statsText(summary: ResultSummary): string {
  const sd = summary.counted < 2 ? "sd needs two trials" : `sd ${shown(summary.sd)}`;
  const percentiles = summary.percentiles.map(({ percent, value }) => `${shown(percent)}%: ${shown(value)}`).join(", ");
  const shares = [
    ...summary.below.map(({ threshold, share }) => `below ${shown(threshold)}: ${shown(share)}`),
    ...summary.above.map(({ threshold, share }) => `above ${shown(threshold)}: ${shown(share)}`),
  ];
  return [`mean ${shown(summary.mean)}, ${sd}`, ...(percentiles === "" ? [] : [`percentiles ${percentiles}`]), ...shares].join("; ");
}

/** The line counting trials where the result is not a number, or "" when there are none. */
function othersText(summary: ResultSummary, trials: number): string {
  if (summary.others.length === 0) return "";
  const kinds = summary.others.slice(0, OTHER_KINDS_LISTED).map(([value, count]) => `${value} ${count}`);
  const more = summary.others.length > OTHER_KINDS_LISTED ? `, ${summary.others.length - OTHER_KINDS_LISTED} more kind(s)` : "";
  return `${trials - summary.counted} of ${trials} trials not a number (${kinds.join(", ")}${more}), left out of its statistics`;
}

/** The lines about one result: its statistics, the trials left out, and the inputs by correlation. */
function resultLines(workbook: Workbook, cells: Located, name: string, summary: ResultSummary, trials: number): string[] {
  const others = othersText(summary, trials);
  if (summary.counted === 0) return [`${name}: no trial gave a number; ${others}`];
  const ranked = summary.correlations.map(({ input, rho }) => {
    const cell = cells.inputs[input]?.cell;
    return `${cell === undefined ? "" : fullName(workbook, cell)} ${rho === null ? "none (constant)" : shown(rho)}`;
  });
  const correlations = `${name} against each input, Spearman's correlation, strongest first: ${ranked.join(", ")}`;
  return [`${name}: ${statsText(summary)}`, ...(others === "" ? [] : [`${name}: ${others}`]), correlations];
}

/** The line saying how many trials ran when the work bound cut them, or "". */
const cutText = (ran: number, asked: number, size: number): string =>
  ran === asked
    ? ""
    : `${ran} of ${asked} trials ran: at most ${SIMULATION_CELL_CALCULATIONS} cell calculations a simulation and each trial recalculates ${size} cells; the draws are numpy's for ${asked} trials, so these are its first ${ran}`;

/** Each input's draws for every trial asked, the correlated ones rearranged; or why the simulation cannot run. */
function drawsFor(workbook: Workbook, request: SimulationRequest, cells: Located): { draws: number[][]; pairs: InputPair[] } | string {
  const pairs = inputPairs(
    workbook,
    cells.inputs.map(({ cell }) => cell),
    request.correlations,
  );
  if (typeof pairs === "string") return pairs;
  const problem = inconsistency(pairs);
  if (problem !== null) return problem;
  const independent = simulationDraws(
    request.seed,
    cells.inputs.map((input) => input.given),
    request.trials,
  );
  const draws = correlatedDraws(independent, pairs);
  return draws === null ? `${request.trials} trials are too few to rearrange ${correlatedInputs(pairs).length} correlated inputs` : { draws, pairs };
}

/** One simulation's text: a heading, each result's lines, the correlations drawn, and how many trials ran. */
function simulationOne(workbook: Workbook, request: SimulationRequest, meter: WorkMeter): string {
  const cells = locate(workbook, request);
  if (typeof cells === "string") return `Simulation not run: ${cells.replace(/\.$/, "")}.`;
  const size = trialCells(workbook, cells);
  const ran = Math.min(request.trials, Math.floor(SIMULATION_CELL_CALCULATIONS / size));
  if (ran === 0)
    return `Simulation not run: each trial recalculates ${size} cells, more than the ${SIMULATION_CELL_CALCULATIONS} cell calculations a simulation may do.`;
  const drawn = drawsFor(workbook, request, cells);
  if (typeof drawn === "string") return `Simulation not run: ${drawn}.`;
  const values = trialValues(workbook, cells, drawn.draws, ran, meter);
  const lines = cells.results.flatMap((result, at) => {
    const summary = resultSummary(
      values.map((trial) => trial[at]),
      drawn.draws,
      request,
      valueText,
    );
    return resultLines(workbook, cells, fullName(workbook, result), summary, ran);
  });
  const inputCells = cells.inputs.map(({ cell }) => cell);
  const extra = [correlationsText(workbook, inputCells, drawn.pairs, drawn.draws, ran), cutText(ran, request.trials, size)];
  return [headText(workbook, cells, request.seed, ran), ...[...lines, ...extra].filter((line) => line !== "").map((line) => `  - ${line}`)].join("\n");
}

/** The heading line of one simulation. */
function headText(workbook: Workbook, cells: Located, seed: number, ran: number): string {
  const names = cells.results.map((result) => fullName(workbook, result)).join(", ");
  return `Simulation of ${names} over ${ran} trials with seed ${seed}, each input drawn as numpy's RandomState(${seed}) draws it, all of one input's draws before the next; the workbook is unchanged:`;
}

/** Each simulation asked for, at most SIMULATE_REQUESTS of them. `meter` is told the cells each recalculation may touch. */
export const simulationCells = (
  sheets: SpreadsheetSheet[],
  requests: SimulationRequest[],
  functions: CustomFunctionSet = NO_CUSTOM_FUNCTIONS,
  meter: WorkMeter = unmetered,
): string[] =>
  answeredRequests(sheets, requests, functions, { limit: SIMULATE_REQUESTS, noun: "simulation(s)" }, (workbook, request) =>
    simulationOne(workbook, request, meter),
  );

/** The text a reply carries about them, or "" when none were asked for. */
export const simulationCellsNote = (lines: string[]): string => requestsNote("Simulations asked for", lines);
