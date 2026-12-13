// The simulations an agent asked for, read with one line for each part that cannot be read, as the other
// what-if requests are: an agent reads silence as "nothing to report". Defaults are filled in here.

import { isRecord } from "agentcalc/internal/guards";
import { describeValue, type Asked } from "./askedRequests";
import { inputProblemsText } from "./inputProblems";
import { distributionOf } from "./simulationDistributions";
import type { AskedDistribution } from "./simulationFamilyFields";

/** One input cell and the distribution its trials draw it from. */
interface SimulationInput {
  cell: string;
  given: AskedDistribution;
}

/** One simulation, its defaults filled in. */
export interface SimulationRequest {
  cells: string[];
  inputs: SimulationInput[];
  trials: number;
  seed: number;
  percentiles: number[];
  below: number[];
  above: number[];
  /** Pairs of inputs whose draws are rearranged toward a rank correlation; none by default. */
  correlations: AskedCorrelation[];
}

/** Two input cells and the Spearman rank correlation their draws should have. */
export interface AskedCorrelation {
  cells: [string, string];
  rho: number;
}

/** What one request may ask for: result cells, inputs, trials, percentiles and thresholds each way. */
export const SIMULATION_ASKED = { cells: 5, inputs: 20, trials: 10_000, percentiles: 9, thresholds: 5, correlations: 190 } as const;
/** numpy's seeds: whole numbers from 0 to 2^32 - 1. */
const MAX_SIMULATION_SEED = 2 ** 32 - 1;
export const SIMULATION_DEFAULTS = { trials: 1000, seed: 0, percentiles: [5, 50, 95] } as const;
const MAX_PERCENT = 100;

const CORRELATIONS_SHOULD = `a list of at most ${SIMULATION_ASKED.correlations} entries such as {"cells": ["Inputs!B2", "Inputs!B3"], "rho": 0.6}, each rho from -1 to 1`;

const SIMULATE_SHAPE = '{ "cells": ["Model!B5"], "inputs": [{ "cell": "Inputs!B1", "distribution": "normal", "mean": 1000, "sd": 100 }] }';

const isFiniteNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const isWhole = (value: unknown, low: number, high: number): value is number => Number.isInteger(value) && Number(value) >= low && Number(value) <= high;
const entriesOf = (list: unknown[]): unknown[] => Array.from(list, (entry: unknown) => entry);

/** A list of at most `most` entries that all pass `check`, or null. */
function listOf<T>(value: unknown, most: number, check: (entry: unknown) => entry is T): T[] | null {
  if (!Array.isArray(value)) return null;
  const entries = entriesOf(value);
  return entries.length <= most && entries.every(check) ? entries.filter(check) : null;
}

const isPercent = (value: unknown): value is number => isFiniteNumber(value) && value >= 0 && value <= MAX_PERCENT;
const isText = (value: unknown): value is string => typeof value === "string";
const isRho = (value: unknown): value is number => isFiniteNumber(value) && value >= -1 && value <= 1;

/** One correlation entry: two cell names and a rho from -1 to 1. */
function correlationOf(entry: unknown): AskedCorrelation | null {
  if (!isRecord(entry) || !Array.isArray(entry["cells"]) || !isRho(entry["rho"])) return null;
  const cells = entriesOf(entry["cells"]);
  const [first, second] = cells;
  return cells.length === 2 && isText(first) && isText(second) ? { cells: [first, second], rho: entry["rho"] } : null;
}

/** The correlation entries, or null when any cannot be read or there are too many. */
function correlationsOf(value: unknown): AskedCorrelation[] | null {
  if (!Array.isArray(value) || value.length > SIMULATION_ASKED.correlations) return null;
  const read = entriesOf(value).map(correlationOf);
  return read.every((each) => each !== null) ? read.filter((each): each is AskedCorrelation => each !== null) : null;
}

/** One input entry read, or the line saying what is wrong with it. */
function inputOf(entry: unknown, index: number): SimulationInput | string {
  if (!isRecord(entry)) return `input ${index + 1} is ${describeValue(entry)}, not an object`;
  const given = distributionOf(entry);
  const cell = entry["cell"];
  const problems = [...(isText(cell) ? [] : [`"cell" is ${describeValue(cell)}, not a cell name`]), ...(Array.isArray(given) ? given : [])];
  if (problems.length > 0 || !isText(cell) || Array.isArray(given)) return `input ${index + 1}: ${problems.join(", ")}`;
  return { cell, given };
}

/** The inputs read, or what is wrong with them. */
function inputsOf(raw: unknown): SimulationInput[] | string[] {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > SIMULATION_ASKED.inputs) {
    return [`"inputs" is ${describeValue(raw)}, not a list of 1 to ${SIMULATION_ASKED.inputs} inputs`];
  }
  const read = entriesOf(raw).map(inputOf);
  const problems = read.filter(isText);
  return problems.length > 0 ? [inputProblemsText(problems)] : read.filter((input): input is SimulationInput => !isText(input));
}

/** An optional field: its default when absent, the value when `check` passes, else the line saying what it should be. */
function optional<T>(entry: Record<string, unknown>, key: string, fallback: T, read: (value: unknown) => T | null, should: string): T | string {
  const value = entry[key];
  if (value === undefined) return fallback;
  return read(value) ?? `"${key}" is ${describeValue(value)}, not ${should}`;
}

/** The optional fields of one entry, defaults filled in, with a line for each that cannot be read. */
function optionsOf(entry: Record<string, unknown>): Omit<SimulationRequest, "cells" | "inputs"> | string[] {
  const trials = optional(
    entry,
    "trials",
    SIMULATION_DEFAULTS.trials,
    (v) => (isWhole(v, 1, SIMULATION_ASKED.trials) ? v : null),
    `a whole number from 1 to ${SIMULATION_ASKED.trials}`,
  );
  const seed = optional(
    entry,
    "seed",
    SIMULATION_DEFAULTS.seed,
    (v) => (isWhole(v, 0, MAX_SIMULATION_SEED) ? v : null),
    `a whole number from 0 to ${MAX_SIMULATION_SEED}`,
  );
  const percentiles = optional(
    entry,
    "percentiles",
    [...SIMULATION_DEFAULTS.percentiles],
    (v) => listOf(v, SIMULATION_ASKED.percentiles, isPercent),
    `a list of at most ${SIMULATION_ASKED.percentiles} numbers from 0 to 100`,
  );
  const thresholds = `a list of at most ${SIMULATION_ASKED.thresholds} finite numbers`;
  const below = optional(entry, "below", [], (v) => listOf(v, SIMULATION_ASKED.thresholds, isFiniteNumber), thresholds);
  const above = optional(entry, "above", [], (v) => listOf(v, SIMULATION_ASKED.thresholds, isFiniteNumber), thresholds);
  const correlations = optional(entry, "correlations", [], correlationsOf, CORRELATIONS_SHOULD);
  const problems = [trials, seed, percentiles, below, above, correlations].filter(isText);
  if (problems.length > 0 || isText(trials) || isText(seed) || isText(percentiles) || isText(below) || isText(above) || isText(correlations)) return problems;
  return { trials, seed, percentiles, below, above, correlations };
}

/** One entry read, or every line saying what is wrong with it. */
function requestOf(entry: Record<string, unknown>): SimulationRequest | string[] {
  const cells = listOf(entry["cells"], SIMULATION_ASKED.cells, isText);
  const cellProblems =
    cells === null || cells.length === 0 ? [`"cells" is ${describeValue(entry["cells"])}, not a list of 1 to ${SIMULATION_ASKED.cells} cell names`] : [];
  const inputs = inputsOf(entry["inputs"]);
  const options = optionsOf(entry);
  const problems = [...cellProblems, ...inputs.filter(isText), ...(Array.isArray(options) ? options : [])];
  if (problems.length > 0 || cells === null || Array.isArray(options)) return problems;
  return { cells, inputs: inputs.filter((input): input is SimulationInput => !isText(input)), ...options };
}

/** The simulations asked for: a list of { cells, inputs, trials?, seed?, percentiles?, below?, above? }. */
export function askedSimulations(raw: unknown): Asked<SimulationRequest> {
  if (raw === undefined || raw === null) return { requests: [], problems: [] };
  if (!Array.isArray(raw)) return { requests: [], problems: [`simulate must be a list such as [${SIMULATE_SHAPE}], not ${describeValue(raw)}.`] };
  const read = entriesOf(raw).map((entry, index) => {
    if (!isRecord(entry)) return [`simulate entry ${index + 1} is ${describeValue(entry)}, not an object such as ${SIMULATE_SHAPE}.`];
    const request = requestOf(entry);
    return Array.isArray(request) ? [`simulate entry ${index + 1}: ${request.join("; ")}.`] : request;
  });
  return {
    requests: read.filter((each): each is SimulationRequest => !Array.isArray(each)),
    problems: read.filter((each): each is string[] => Array.isArray(each)).flat(),
  };
}
