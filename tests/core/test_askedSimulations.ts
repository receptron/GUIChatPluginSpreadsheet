// Reading a simulate request: defaults filled in, every distribution's parameters, and one line for each
// part that cannot be read (missing, wrong type, out of range, empty, too long).

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { askedSimulations, SIMULATION_ASKED, SIMULATION_DEFAULTS } from "../../src/core/askedSimulations.js";
import { DISCRETE_VALUES, distributionOf, kahanSum, PROBABILITY_TOLERANCE } from "../../src/core/simulationDistributions.js";

const NORMAL = { cell: "A1", distribution: "normal", mean: 10, sd: 2 };
const entry = (extra: Record<string, unknown> = {}): Record<string, unknown> => ({ cells: ["A5"], inputs: [NORMAL], ...extra });
const problemsOf = (raw: unknown): string[] => askedSimulations(raw).problems;

describe("a simulate request", () => {
  it("is nothing when absent, and fills in the defaults", () => {
    assert.deepEqual(askedSimulations(undefined), { requests: [], problems: [] });
    assert.deepEqual(askedSimulations(null), { requests: [], problems: [] });
    assert.deepEqual(askedSimulations([entry()]).requests, [
      {
        cells: ["A5"],
        inputs: [{ cell: "A1", given: { distribution: "normal", mean: 10, sd: 2 } }],
        trials: SIMULATION_DEFAULTS.trials,
        seed: SIMULATION_DEFAULTS.seed,
        percentiles: [...SIMULATION_DEFAULTS.percentiles],
        below: [],
        above: [],
        correlations: [],
      },
    ]);
  });

  it("keeps what is given, reading only the fields it uses", () => {
    const [request] = askedSimulations([entry({ trials: 7, seed: 2 ** 32 - 1, percentiles: [0, 100], below: [1], above: [2, 3], extra: true })]).requests;
    assert.deepEqual(request && { trials: request.trials, seed: request.seed, percentiles: request.percentiles, below: request.below, above: request.above }, {
      trials: 7,
      seed: 2 ** 32 - 1,
      percentiles: [0, 100],
      below: [1],
      above: [2, 3],
    });
  });

  it("is refused when it is not a list, or an entry is not an object", () => {
    assert.match(problemsOf({ cells: ["A5"] })[0] ?? "", /^simulate must be a list such as \[/);
    assert.match(problemsOf([3])[0] ?? "", /^simulate entry 1 is the number 3, not an object such as /);
  });

  it("names every field that cannot be read, in one line per entry, and runs the good entries", () => {
    const asked = askedSimulations([entry({ cells: [], trials: 0, seed: -1, percentiles: [101], below: "x", above: [1, 2, 3, 4, 5, 6] }), entry()]);
    assert.equal(asked.requests.length, 1);
    assert.deepEqual(asked.problems, [
      `simulate entry 1: "cells" is a list, not a list of 1 to ${SIMULATION_ASKED.cells} cell names; "trials" is the number 0, not a whole number from 1 to ${SIMULATION_ASKED.trials}; "seed" is the number -1, not a whole number from 0 to 4294967295; "percentiles" is a list, not a list of at most ${SIMULATION_ASKED.percentiles} numbers from 0 to 100; "below" is the text "x", not a list of at most ${SIMULATION_ASKED.thresholds} finite numbers; "above" is a list, not a list of at most ${SIMULATION_ASKED.thresholds} finite numbers.`,
    ]);
  });

  it("refuses fractional or too many trials, and too many cells or inputs", () => {
    assert.match(problemsOf([entry({ trials: 2.5 })])[0] ?? "", /"trials" is the number 2\.5/);
    assert.match(problemsOf([entry({ trials: SIMULATION_ASKED.trials + 1 })])[0] ?? "", /"trials" is the number 10001/);
    assert.match(
      problemsOf([entry({ cells: Array.from({ length: SIMULATION_ASKED.cells + 1 }, () => "A5") })])[0] ?? "",
      /"cells" is a list, not a list of 1 to 5/,
    );
    assert.match(
      problemsOf([entry({ inputs: Array.from({ length: SIMULATION_ASKED.inputs + 1 }, () => NORMAL) })])[0] ?? "",
      /"inputs" is a list, not a list of 1 to 20 inputs/,
    );
    assert.match(problemsOf([entry({ inputs: [] })])[0] ?? "", /"inputs" is a list, not a list of 1 to 20 inputs/);
    assert.match(problemsOf([{ cells: ["A5"] }])[0] ?? "", /"inputs" is missing, not a list/);
    assert.match(problemsOf([entry({ cells: [1] })])[0] ?? "", /"cells" is a list, not a list/);
  });

  it("names each input that cannot be read by its place", () => {
    const asked = askedSimulations([entry({ inputs: [NORMAL, "B1", { distribution: "normal", mean: 1, sd: 1 }, { cell: "B2", distribution: "gumma" }] })]);
    assert.deepEqual(asked.problems, [
      'simulate entry 1: input 2 is the text "B1", not an object; input 3: "cell" is missing, not a cell name; input 4: "distribution" is the text "gumma", not one of normal, uniform, triangular, lognormal, discrete, gamma, weibull, expon, beta, pert, empirical.',
    ]);
  });
});

const read = (fields: Record<string, unknown>): unknown => distributionOf(fields);

describe("a distribution", () => {
  it("reads each of the five", () => {
    assert.deepEqual(read({ distribution: "normal", mean: 1, sd: 0 }), { distribution: "normal", mean: 1, sd: 0 });
    assert.deepEqual(read({ distribution: "uniform", low: 2, high: 2 }), { distribution: "uniform", low: 2, high: 2 });
    assert.deepEqual(read({ distribution: "triangular", low: 1, mode: 1, high: 3 }), { distribution: "triangular", low: 1, mode: 1, high: 3 });
    assert.deepEqual(read({ distribution: "lognormal", mean: -1, sigma: 0.5 }), { distribution: "lognormal", mean: -1, sigma: 0.5 });
    assert.deepEqual(read({ distribution: "discrete", values: [1, 2], probabilities: [0.25, 0.75] }), {
      distribution: "discrete",
      values: [1, 2],
      probabilities: [0.25, 0.75],
    });
  });

  it("refuses parameters numpy refuses", () => {
    assert.deepEqual(read({ distribution: "normal", mean: 1, sd: -1 }), ['"sd" is -1, below 0']);
    assert.deepEqual(read({ distribution: "lognormal", mean: 1, sigma: -0.1 }), ['"sigma" is -0.1, below 0']);
    assert.deepEqual(read({ distribution: "uniform", low: 3, high: 2 }), ['"low" 3 is above "high" 2']);
    assert.deepEqual(read({ distribution: "uniform", low: -1e308, high: 1e308 }), ['"high" 1e+308 minus "low" -1e+308 overflows, which numpy refuses']);
    assert.deepEqual(read({ distribution: "uniform", low: 0, high: Number.MAX_VALUE }), { distribution: "uniform", low: 0, high: Number.MAX_VALUE });
    assert.deepEqual(read({ distribution: "triangular", low: 1, mode: 4, high: 3 }), ['"mode" 4 is outside [1, 3]']);
    assert.deepEqual(read({ distribution: "triangular", low: 1, mode: 0, high: 3 }), ['"mode" 0 is outside [1, 3]']);
  });

  it("names every missing or non-finite parameter", () => {
    assert.deepEqual(read({ distribution: "triangular", low: "1", high: Number.POSITIVE_INFINITY }), [
      '"low" is the text "1", not a finite number',
      '"mode" is missing, not a finite number',
      '"high" is the number Infinity, not a finite number',
    ]);
    assert.deepEqual(read({ distribution: "normal", mean: Number.NaN, sd: null }), [
      '"mean" is the number NaN, not a finite number',
      '"sd" is null, not a finite number',
    ]);
    assert.deepEqual(read({}), [
      '"distribution" is missing, not one of normal, uniform, triangular, lognormal, discrete, gamma, weibull, expon, beta, pert, empirical',
    ]);
    assert.deepEqual(read({ distribution: "constructor" }), [
      '"distribution" is the text "constructor", not one of normal, uniform, triangular, lognormal, discrete, gamma, weibull, expon, beta, pert, empirical',
    ]);
  });

  it("refuses discrete values and probabilities numpy's choice refuses", () => {
    assert.deepEqual(read({ distribution: "discrete", values: [], probabilities: [] }), [`"values" is not a list of 1 to ${DISCRETE_VALUES} finite numbers`]);
    assert.deepEqual(read({ distribution: "discrete", values: ["a"], probabilities: [1] }), [
      `"values" is not a list of 1 to ${DISCRETE_VALUES} finite numbers`,
    ]);
    assert.deepEqual(read({ distribution: "discrete", values: Array.from({ length: DISCRETE_VALUES + 1 }, () => 1), probabilities: [] }), [
      `"values" is not a list of 1 to ${DISCRETE_VALUES} finite numbers`,
    ]);
    assert.deepEqual(read({ distribution: "discrete", values: [1, 2], probabilities: [1] }), ['"probabilities" has 1 entries, "values" 2']);
    assert.deepEqual(read({ distribution: "discrete", values: [1, 2], probabilities: [1.5, -0.5] }), ['"probabilities" holds a number below 0']);
    assert.deepEqual(read({ distribution: "discrete", values: [1, 2], probabilities: [0.5, 0.6] }), ['"probabilities" sum to 1.1, not 1']);
    assert.deepEqual(read({ distribution: "discrete", values: [1], probabilities: "1" }), ['"probabilities" is not a list of finite numbers']);
  });

  it("accepts probabilities whose Kahan sum is within numpy's tolerance of 1, and no further", () => {
    assert.ok(!Array.isArray(read({ distribution: "discrete", values: [1, 2], probabilities: [0.5, 0.5 + PROBABILITY_TOLERANCE / 2] })));
    assert.ok(Array.isArray(read({ distribution: "discrete", values: [1, 2], probabilities: [0.5, 0.5 + 2 * PROBABILITY_TOLERANCE] })));
    assert.equal(kahanSum([0.1, 0.2, 0.3, 0.4]), 1);
    assert.equal(kahanSum([]), 0);
  });
});
