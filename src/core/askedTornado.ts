// The tornado requests an agent asked for, read with one line for each part that cannot be read, as the
// other what-if requests are: an agent reads silence as "nothing to report".

import { isRecord } from "agentcalc/internal/guards";
import { describeValue, type Asked } from "./askedRequests";

/** An input moved to the two values given, rather than by the relative change. */
export interface TornadoInput {
  cell: string;
  low: number;
  high: number;
}

/** One tornado an agent asked for: the inputs of `cell` ranked by how far each moves it. */
export interface TornadoRequest {
  cell: string;
  /** The relative change each input is moved by either way, 0 < change ≤ 1. */
  change?: number;
  inputs?: TornadoInput[];
}

const TORNADO_SHAPE = '{ "cell": "Model!B4", "change": 0.1 }';

const isFiniteNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const isChange = (value: unknown): value is number => isFiniteNumber(value) && value > 0 && value <= 1;

const isTornadoInput = (input: unknown): input is TornadoInput =>
  isRecord(input) && typeof input["cell"] === "string" && isFiniteNumber(input["low"]) && isFiniteNumber(input["high"]);

/** What is wrong with each field of one tornado entry; none when it can be run. */
function tornadoFieldProblems(entry: Record<string, unknown>): string[] {
  const { cell, change, inputs } = entry;
  const listed = inputs === undefined || (Array.isArray(inputs) && Array.from(inputs, (input: unknown) => input).every(isTornadoInput));
  return [
    ...(typeof cell === "string" ? [] : [`"cell" is ${describeValue(cell)}, not a cell name`]),
    ...(change === undefined || isChange(change) ? [] : [`"change" is ${describeValue(change)}, not a number above 0 and at most 1`]),
    ...(listed ? [] : [`"inputs" is not a list of { "cell": "Inputs!B1", "low": 80, "high": 120 } with finite numbers`]),
  ];
}

/** The line for one tornado entry that cannot be run, or null when it can. */
function tornadoEntryProblem(entry: unknown, index: number): string | null {
  if (!isRecord(entry)) return `tornado entry ${index + 1} is ${describeValue(entry)}, not an object such as ${TORNADO_SHAPE}.`;
  const problems = tornadoFieldProblems(entry);
  return problems.length === 0 ? null : `tornado entry ${index + 1}: ${problems.join("; ")}.`;
}

/** An entry that can be run, read with only the fields a tornado uses. */
function tornadoRequest(entry: unknown): TornadoRequest[] {
  if (!isRecord(entry) || tornadoFieldProblems(entry).length > 0) return [];
  const { cell, change, inputs } = entry;
  if (typeof cell !== "string") return [];
  const given = Array.isArray(inputs) ? inputs.filter(isTornadoInput).map(({ cell: input, low, high }) => ({ cell: input, low, high })) : [];
  return [{ cell, ...(isChange(change) ? { change } : {}), ...(given.length > 0 ? { inputs: given } : {}) }];
}

/** The tornadoes asked for: a list of { cell, change?, inputs? }. */
export function askedTornadoes(raw: unknown): Asked<TornadoRequest> {
  if (raw === undefined || raw === null) return { requests: [], problems: [] };
  if (!Array.isArray(raw)) return { requests: [], problems: [`tornado must be a list such as [${TORNADO_SHAPE}], not ${describeValue(raw)}.`] };
  const entries = Array.from(raw, (entry: unknown) => entry);
  const problems = entries.flatMap((entry, index) => tornadoEntryProblem(entry, index) ?? []);
  return { requests: entries.flatMap(tornadoRequest), problems };
}
