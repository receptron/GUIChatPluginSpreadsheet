// One result's summary over a simulation's trials: the trials where it is not a finite number counted by what
// it was and left out, the rest summarised as numpy and scipy summarise them, and the inputs ranked by
// Spearman's correlation with it, strongest first.

import { numpyMean, percentileOfSorted, sampleSd, shareBeyond, spearman } from "./simulationStats";

/** One input's correlation with the result; null when the input or the result is constant. */
interface InputCorrelation {
  input: number;
  rho: number | null;
}

export interface ResultSummary {
  /** The trials where the result is a finite number. */
  counted: number;
  /** How many trials gave each value that is not a finite number, keyed by how the reply shows it, most first. */
  others: [string, number][];
  mean: number;
  sd: number;
  percentiles: { percent: number; value: number }[];
  below: { threshold: number; share: number }[];
  above: { threshold: number; share: number }[];
  /** Strongest |rho| first, ties in the order given; no correlation last. */
  correlations: InputCorrelation[];
}

export interface SummaryAsked {
  percentiles: number[];
  below: number[];
  above: number[];
}

const isFiniteNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

/** How many trials gave each value that is not a finite number, most first, ties in the order first met. */
function otherValues(values: unknown[], shownAs: (value: unknown) => string): [string, number][] {
  const counts = new Map<string, number>();
  values.filter((value) => !isFiniteNumber(value)).forEach((value) => counts.set(shownAs(value), (counts.get(shownAs(value)) ?? 0) + 1));
  return [...counts.entries()].toSorted((a, b) => b[1] - a[1]);
}

/** The inputs by the strength of their correlation with the result, over the trials counted. */
function correlationsOf(kept: number[], counted: number[], draws: number[][]): InputCorrelation[] {
  const all = draws.map((inputDraws, input) => ({
    input,
    rho: spearman(
      kept.map((trial) => inputDraws[trial] ?? Number.NaN),
      counted,
    ),
  }));
  const measured = all.filter((each) => each.rho !== null).toSorted((a, b) => Math.abs(b.rho ?? 0) - Math.abs(a.rho ?? 0));
  return [...measured, ...all.filter((each) => each.rho === null)];
}

/** The summary of one result's value in each trial; `draws[input][trial]` is what the trial wrote into that input. */
export function resultSummary(values: unknown[], draws: number[][], asked: SummaryAsked, shownAs: (value: unknown) => string): ResultSummary {
  const kept = values.flatMap((value, trial) => (isFiniteNumber(value) ? [trial] : []));
  const counted = values.filter(isFiniteNumber);
  const sorted = counted.toSorted((a, b) => a - b);
  return {
    counted: counted.length,
    others: otherValues(values, shownAs),
    mean: numpyMean(counted),
    sd: sampleSd(counted),
    percentiles: asked.percentiles.map((percent) => ({ percent, value: percentileOfSorted(sorted, percent) })),
    below: asked.below.map((threshold) => ({ threshold, share: shareBeyond(counted, threshold, false) })),
    above: asked.above.map((threshold) => ({ threshold, share: shareBeyond(counted, threshold, true) })),
    correlations: correlationsOf(kept, counted, draws),
  };
}
