// The correlations a simulation asks between its inputs: each pair found among the inputs, the target matrix
// of the inputs they name, and the draws of those inputs rearranged by Iman-Conover. Inputs named in no pair
// keep their draws as numpy gave them.

import type { AskedCorrelation } from "./askedSimulations";
import { imanConover, lowerFactor, scoreCorrelation } from "./imanConover";
import { spearman } from "./simulationStats";
import { shown } from "./tornadoCells";
import { fullName, sameCell } from "./whatIfValues";
import { locateCell, type NamedCell, type Workbook } from "./workbookCells";

/** A pair of inputs, by their place among the simulation's inputs, and its target rho. */
export interface InputPair {
  first: number;
  second: number;
  rho: number;
}

/** The place of the input a correlation names, or the sentence saying it is not one. */
function inputAt(workbook: Workbook, inputs: NamedCell[], written: string): number | string {
  const cell = locateCell(workbook, written);
  if (typeof cell === "string") return cell.replace(/\.$/, "");
  const at = inputs.findIndex((input) => sameCell(input, cell));
  return at === -1 ? `${fullName(workbook, cell)} is correlated but is not one of the inputs` : at;
}

/** One correlation as a pair of input places, or why it cannot be. */
function pairOf(workbook: Workbook, inputs: NamedCell[], asked: AskedCorrelation): InputPair | string {
  const [first, second] = asked.cells.map((cell) => inputAt(workbook, inputs, cell));
  if (typeof first === "string") return first;
  if (typeof second === "string") return second;
  if (first === undefined || second === undefined) return "a correlation names fewer than two cells";
  const pair = { first: Math.min(first, second), second: Math.max(first, second), rho: asked.rho };
  return first === second ? `${pairName(workbook, inputs, pair).split(" and ")[0] ?? ""} is correlated with itself` : pair;
}

/** The pairs asked, or the sentence saying why one cannot be used. */
export function inputPairs(workbook: Workbook, inputs: NamedCell[], asked: AskedCorrelation[]): InputPair[] | string {
  const pairs = asked.map((each) => pairOf(workbook, inputs, each));
  const problem = pairs.find((pair): pair is string => typeof pair === "string");
  if (problem !== undefined) return problem;
  const read = pairs.filter((pair): pair is InputPair => typeof pair !== "string");
  const twice = read.find((pair, at) => read.findIndex((other) => other.first === pair.first && other.second === pair.second) !== at);
  return twice === undefined ? read : `the correlation of ${pairName(workbook, inputs, twice)} is given twice`;
}

/** `S!A1 and S!A2`. */
const pairName = (workbook: Workbook, inputs: NamedCell[], pair: InputPair): string =>
  [pair.first, pair.second].map((at) => (inputs[at] === undefined ? "" : fullName(workbook, inputs[at]))).join(" and ");

/** The inputs the pairs name, in input order. */
export const correlatedInputs = (pairs: InputPair[]): number[] => [...new Set(pairs.flatMap((pair) => [pair.first, pair.second]))].toSorted((a, b) => a - b);

/** The target correlation matrix of the scores over the correlated inputs: 1 on the diagonal, 0 where no pair is given. */
export function targetMatrix(pairs: InputPair[]): number[][] {
  const members = correlatedInputs(pairs);
  return members.map((row) =>
    members.map((col) => {
      if (row === col) return 1;
      const pair = pairs.find((each) => each.first === Math.min(row, col) && each.second === Math.max(row, col));
      return pair === undefined ? 0 : scoreCorrelation(pair.rho);
    }),
  );
}

/** Why the pairs cannot hold together (their matrix is not positive definite), or null. */
export const inconsistency = (pairs: InputPair[]): string | null =>
  pairs.length === 0 || lowerFactor(targetMatrix(pairs)) !== null
    ? null
    : "the correlations asked for cannot hold together: their matrix is not positive definite (pairs that contradict each other)";

/** Every input's draws with the correlated ones rearranged; null when there are too few trials to rearrange them. */
export function correlatedDraws(draws: number[][], pairs: InputPair[]): number[][] | null {
  if (pairs.length === 0) return draws;
  const members = correlatedInputs(pairs);
  const rearranged = imanConover(
    members.map((at) => draws[at] ?? []),
    targetMatrix(pairs),
  );
  if (rearranged === null) return null;
  return draws.map((column, at) => rearranged[members.indexOf(at)] ?? column);
}

/** The line giving each pair's asked and drawn Spearman correlation over the trials run, or "" with no pairs. */
export function correlationsText(workbook: Workbook, inputs: NamedCell[], pairs: InputPair[], draws: number[][], ran: number): string {
  if (pairs.length === 0) return "";
  const drawn = pairs.map((pair) => {
    const rho = spearman((draws[pair.first] ?? []).slice(0, ran), (draws[pair.second] ?? []).slice(0, ran));
    return `${pairName(workbook, inputs, pair)} asked ${shown(pair.rho)}, drawn ${rho === null ? "none (constant)" : shown(rho)}`;
  });
  return `inputs correlated by Iman-Conover, each keeping numpy's draws in a new order (Spearman's): ${drawn.join("; ")}`;
}
