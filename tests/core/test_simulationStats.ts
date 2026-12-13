// The simulation's summary rules on their own: numpy's pairwise sum, mean, sd and linear percentile, the shares
// beyond a threshold, average ranks and Spearman's correlation, on normal inputs and the edges (empty, one
// value, constants, ties). Properties over generated lists; rerun with SIMULATION_STATS_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { averageRanks, numpyMean, numpySum, pearson, percentileOfSorted, sampleSd, shareBeyond, spearman } from "../../src/core/simulationStats.js";
import { resultSummary } from "../../src/core/simulationSummary.js";
import { cumulativeShares, drawsOf, randomState } from "../../src/engine/functions/numpy-legacy-draws-math.js";
import { seededRandom } from "../engine/seededRandom.js";

const SEED = Number(process.env["SIMULATION_STATS_SEED"] ?? Date.now() % 1_000_000) || 1;
const ROUNDS = 200;
const LONGEST = 700;

describe("the summary rules", () => {
  it("sum and average as numpy does, NaN for nothing", () => {
    assert.equal(numpySum([]), 0);
    assert.equal(numpySum([1, 2, 3]), 6);
    assert.equal(numpyMean([2, 4]), 3);
    assert.ok(Number.isNaN(numpyMean([])));
    assert.equal(numpySum(Array.from({ length: 1000 }, () => 0.1)), 100.00000000000001, "numpy.sum([0.1] * 1000)");
  });

  it("give the sample sd, NaN below two values and 0 for a constant", () => {
    assert.equal(sampleSd([2, 4, 4, 4, 5, 5, 7, 9]), Math.sqrt(32 / 7));
    assert.ok(Number.isNaN(sampleSd([5])));
    assert.ok(Number.isNaN(sampleSd([])));
    assert.equal(sampleSd([3, 3, 3]), 0);
  });

  it("interpolate percentiles linearly, ends at 0 and 100, NaN for nothing", () => {
    const sorted = [1, 2, 3, 4, 10];
    assert.equal(percentileOfSorted(sorted, 0), 1);
    assert.equal(percentileOfSorted(sorted, 100), 10);
    assert.equal(percentileOfSorted(sorted, 50), 3);
    assert.equal(percentileOfSorted(sorted, 90), 7.6000000000000005, "numpy.percentile([1, 2, 3, 4, 10], 90)");
    assert.equal(percentileOfSorted([7], 30), 7);
    assert.ok(Number.isNaN(percentileOfSorted([], 50)));
  });

  it("count strictly below and above, NaN for nothing", () => {
    assert.equal(shareBeyond([1, 2, 3, 4], 2, false), 0.25);
    assert.equal(shareBeyond([1, 2, 3, 4], 2, true), 0.5);
    assert.ok(Number.isNaN(shareBeyond([], 2, true)));
  });

  it("rank ties by the mean of their places, and correlate ranks; null for a constant or a single value", () => {
    assert.deepEqual(averageRanks([10, 20, 10, 30, 20, 20]), [1.5, 4, 1.5, 6, 4, 4]);
    assert.deepEqual(averageRanks([]), []);
    assert.equal(spearman([1, 2, 3, 4], [10, 20, 30, 1000]), 1);
    assert.equal(spearman([1, 2, 3, 4], [4, 3, 2, 1]), -1);
    assert.equal(spearman([1, 1, 1], [1, 2, 3]), null);
    assert.equal(spearman([1, 2, 3], [5, 5, 5]), null);
    assert.equal(spearman([1], [2]), null);
    assert.equal(pearson([1, 2], [2, 4]), 0.9999999999999999, "numpy.corrcoef([1, 2], [2, 4])");
  });

  it("summarise a result, its errors counted by kind most first and left out", () => {
    const summary = resultSummary([1, "#N/A", 3, "#DIV/0!", "#DIV/0!", 2], [[6, 0, 4, 0, 0, 5]], { percentiles: [50], below: [2], above: [2] }, String);
    assert.equal(summary.counted, 3);
    assert.deepEqual(summary.others, [
      ["#DIV/0!", 2],
      ["#N/A", 1],
    ]);
    assert.equal(summary.mean, 2);
    assert.deepEqual(summary.percentiles, [{ percent: 50, value: 2 }]);
    assert.deepEqual(summary.below, [{ threshold: 2, share: 1 / 3 }]);
    assert.deepEqual(summary.correlations, [{ input: 0, rho: -1 }]);
  });

  it("list inputs strongest first, ties in the order given, constants last", () => {
    const summary = resultSummary(
      [1, 2, 3, 4],
      [
        [1, 1, 1, 1],
        [4, 3, 2, 1],
        [1, 2, 4, 3],
        [1, 2, 3, 4],
      ],
      { percentiles: [], below: [], above: [] },
      String,
    );
    assert.deepEqual(
      summary.correlations.map(({ input }) => input),
      [1, 3, 2, 0],
    );
  });
});

describe("the draws", () => {
  it("divide cumulative weights by their last, and draw a value with probability 0 never", () => {
    assert.deepEqual(cumulativeShares([1, 1, 2]), [0.25, 0.5, 1]);
    const drawn = drawsOf(randomState(3), { distribution: "discrete", values: [1, 2, 3], probabilities: [0.5, 0, 0.5] }, 500);
    assert.ok(!drawn.includes(2));
  });

  it("give constants for sd 0, sigma 0 and low = high, each still taking its draws", () => {
    const stream = randomState(9);
    assert.deepEqual(drawsOf(stream, { distribution: "normal", mean: 4, sd: 0 }, 3), [4, 4, 4]);
    assert.deepEqual(drawsOf(stream, { distribution: "triangular", low: 2, mode: 2, high: 2 }, 2), [2, 2]);
    assert.deepEqual(drawsOf(stream, { distribution: "lognormal", mean: 0, sigma: 0 }, 1), [1]);
    const fresh = randomState(9);
    drawsOf(fresh, { distribution: "normal", mean: 0, sd: 1 }, 3);
    drawsOf(fresh, { distribution: "uniform", low: 0, high: 1 }, 2);
    drawsOf(fresh, { distribution: "normal", mean: 0, sd: 1 }, 1);
    assert.deepEqual(drawsOf(stream, { distribution: "uniform", low: 0, high: 1 }, 4), drawsOf(fresh, { distribution: "uniform", low: 0, high: 1 }, 4));
  });
});

describe(`summary properties over generated lists (seed ${SEED})`, () => {
  it("keep percentiles ordered and within the values, ranks a permutation's sum, and |rho| at most 1", () => {
    const random = seededRandom(SEED);
    Array.from({ length: ROUNDS }).forEach((_, round) => {
      const values = Array.from({ length: 1 + Math.floor(random() * LONGEST) }, () => Math.round((random() - 0.5) * 100) / (random() < 0.5 ? 1 : 7));
      const sorted = values.toSorted((a, b) => a - b);
      const label = `seed ${SEED} round ${round}`;
      const percentiles = [0, 5, 25, 50, 75, 95, 100].map((percent) => percentileOfSorted(sorted, percent));
      assert.ok(
        percentiles.every((value, at) => at === 0 || value >= (percentiles[at - 1] ?? value)),
        label,
      );
      // === rather than Object.is: numpy's 0th percentile of [-0, 1] is +0 too, and both print as 0.
      assert.ok(percentiles[0] === sorted[0] && percentiles.at(-1) === sorted.at(-1), label);
      assert.equal(numpySum(averageRanks(values)), (values.length * (values.length + 1)) / 2, label);
      const rho = spearman(
        values,
        values.map((value) => value * value),
      );
      assert.ok(rho === null || Math.abs(rho) <= 1, label);
      assert.ok(
        Math.abs(numpyMean(values) - values.reduce((sum, value) => sum + value, 0) / values.length) <= 1e-9 * Math.max(1, Math.abs(numpyMean(values))),
        label,
      );
    });
  });
});
