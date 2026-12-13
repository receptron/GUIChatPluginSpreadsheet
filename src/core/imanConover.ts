// Correlated simulation inputs by Iman and Conover's method (1982): each correlated input keeps exactly the
// draws numpy gave it, reordered across trials so their rank correlations come near the targets. The scores
// start from the draws' own ranks, so nothing more is taken from the stream and a run stays reproducible.

import { cholesky } from "agentcalc/internal/functions/linear-algebra-math";
import { normalQuantile } from "agentcalc/internal/functions/distribution-math";
import { isSpreadsheetErrorValue } from "agentcalc/internal/spreadsheet-errors";

type Matrix = number[][];

/** The scores' Pearson correlation that gives a Spearman correlation `rho` for normal scores: 2 sin(πρ/6). */
export const scoreCorrelation = (rho: number): number => 2 * Math.sin((Math.PI * rho) / 6);

/** Each value's rank from 0, ties in the order given. */
export function ranksOf(values: number[]): number[] {
  const order = values.map((value, at) => ({ value, at })).toSorted((x, y) => x.value - y.value || x.at - y.at);
  const ranks = values.map(() => 0);
  order.forEach(({ at }, rank) => {
    ranks[at] = rank;
  });
  return ranks;
}

/** Van der Waerden's scores: the normal quantile of i / (n + 1) for i from 1 to n. */
const scores = (count: number): number[] => Array.from({ length: count }, (_slot, at) => normalQuantile((at + 1) / (count + 1)));

/** The Pearson correlation matrix of a matrix's columns, each column given as a list. */
function columnCorrelations(columns: Matrix): Matrix {
  const centred = columns.map((column) => {
    const mean = column.reduce((sum, value) => sum + value, 0) / column.length;
    return column.map((value) => value - mean);
  });
  const norms = centred.map((column) => Math.sqrt(column.reduce((sum, value) => sum + value * value, 0)));
  return centred.map((left, i) =>
    centred.map((right, j) => left.reduce((sum, value, t) => sum + value * (right[t] ?? 0), 0) / ((norms[i] ?? 1) * (norms[j] ?? 1))),
  );
}

/** The lower-triangular factor L of a matrix, or null when it is not positive definite. */
export function lowerFactor(matrix: Matrix): Matrix | null {
  const factor = cholesky(matrix);
  return isSpreadsheetErrorValue(factor) ? null : factor;
}

/** y with L·y = s, L lower triangular. */
function forwardSolved(lower: Matrix, s: number[]): number[] {
  const y: number[] = [];
  s.forEach((value, i) => {
    const row = lower[i] ?? [];
    const known = y.reduce((sum, each, j) => sum + (row[j] ?? 0) * each, 0);
    y.push((value - known) / (row[i] ?? 1));
  });
  return y;
}

/** L·y, L lower triangular. */
const lowerTimes = (lower: Matrix, y: number[]): number[] => lower.map((row) => y.reduce((sum, each, j) => sum + (row[j] ?? 0) * each, 0));

/**
 * The draws of each input, `draws[input][trial]`, reordered so their rank correlations near `target`, a
 * correlation matrix of the scores (see scoreCorrelation). Null when the scores' own correlation cannot be
 * factored, as with fewer trials than inputs.
 */
export function imanConover(draws: Matrix, target: Matrix): Matrix | null {
  const count = draws[0]?.length ?? 0;
  const base = scores(count);
  const scored = draws.map((column) => ranksOf(column).map((rank) => base[rank] ?? 0));
  const [have, want] = [lowerFactor(columnCorrelations(scored)), lowerFactor(target)];
  if (have === null || want === null) return null;
  const rows = Array.from({ length: count }, (_slot, trial) =>
    lowerTimes(
      want,
      forwardSolved(
        have,
        scored.map((column) => column[trial] ?? 0),
      ),
    ),
  );
  return draws.map((column, input) => {
    const sorted = column.toSorted((x, y) => x - y);
    return ranksOf(rows.map((row) => row[input] ?? 0)).map((rank) => sorted[rank] ?? Number.NaN);
  });
}
