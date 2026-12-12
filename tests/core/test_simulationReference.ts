// The simulation's draws and summaries against numpy 2.5.2 and scipy 1.18.1 themselves, over the cases
// tests/tools/generate_simulation_reference.py drew: seeds up to 2^32 - 1, odd counts so a normal input's kept
// value crosses into the next input, counts past the Mersenne Twister's refills, constants and ties; and the
// families on the standard exponential and beta, and draws from data, mixed with those on one stream.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isRecord } from "../../src/engine/guards.js";
import { distributionOf } from "../../src/core/simulationDistributions.js";
import type { Distribution } from "../../src/engine/functions/numpy-legacy-draws-math.js";
import { simulationDraws } from "../../src/core/simulationDraws.js";
import { numpyMean, percentileOfSorted, sampleSd, shareBeyond, spearman } from "../../src/core/simulationStats.js";

// numpy's arm64 build fuses `loc + scale * x` into one rounding, its x86-64 build does not, and C's exp and log
// may differ from V8's in the last bit: so normal, uniform and lognormal draws agree to a few ulps, not bit for bit.
const DRAW_CLOSE = 1e-13;
const SUMMARY_CLOSE = 1e-12;

const fixture: unknown = JSON.parse(readFileSync(new URL("../engine/fixtures/simulation-reference.json", import.meta.url), "utf8"));

const listIn = (value: unknown, key: string): unknown[] =>
  isRecord(value) && Array.isArray(value[key]) ? Array.from(value[key], (each: unknown) => each) : [];
const numbersIn = (value: unknown, key: string): number[] => listIn(value, key).map(Number);
const numberIn = (value: unknown, key: string): number => (isRecord(value) ? Number(value[key]) : Number.NaN);

/** One fixture input, read as the request reads it; an empirical input carries its data in place of a range. */
function inputOf(input: unknown): Distribution {
  if (isRecord(input) && input["distribution"] === "empirical") return { distribution: "empirical", values: numbersIn(input, "data") };
  const given = isRecord(input) ? distributionOf(input) : ["not an object"];
  if (Array.isArray(given) || given.distribution === "empirical") throw new Error(`fixture input refused: ${JSON.stringify(given)}`);
  return given;
}

/** The fixture's inputs; a case whose input the reader refuses fails. */
const inputsOf = (value: unknown): Distribution[] => listIn(value, "inputs").map(inputOf);

/** Within `tolerance` of the expected value's size, or of 1 below it unless `floor` is 0 (then purely relative). */
const close = (actual: number, expected: number, tolerance: number, floor = 1): boolean =>
  actual === expected || Math.abs(actual - expected) <= tolerance * Math.max(floor, Math.abs(expected));

/** Distributions whose draws involve no multiply-add numpy's builds round differently: equal bit for bit. */
const EXACT_KINDS = new Set(["triangular", "discrete", "empirical"]);

/** Each draw case of one fixture section against the engine's draws, relative to 1 below 1 unless `floor` is 0. */
const drawCases = (section: string, floor: number): void => {
  const cases = listIn(fixture, section);
  it("has the fixture's cases", () => assert.ok(cases.length > 0));
  cases.forEach((each, index) => {
    const [seed, count, inputs, at] = [numberIn(each, "seed"), numberIn(each, "count"), inputsOf(each), numbersIn(each, "at")];
    it(`case ${index}: seed ${seed}, ${count} draws of ${inputs.map((input) => input.distribution).join(", ")}`, () => {
      const drawn = simulationDraws(seed, inputs, count);
      listIn(each, "draws").forEach((expected, input) => {
        const exact = EXACT_KINDS.has(inputs[input]?.distribution ?? "");
        numbersIn({ draws: expected }, "draws").forEach((value, place) => {
          const actual = drawn[input]?.[at[place] ?? -1] ?? Number.NaN;
          assert.ok(exact ? actual === value : close(actual, value, DRAW_CLOSE, floor), `input ${input} draw ${at[place]}: ${actual}, numpy ${value}`);
        });
      });
    });
  });
};

describe("simulation draws against numpy's RandomState", () => drawCases("draws", 1));
// Purely relative: a beta of tiny shapes draws values far below 1, which an absolute bound would wave through.
describe("gamma, weibull, expon, beta, PERT and empirical draws against numpy's RandomState", () => drawCases("familyDraws", 0));

/** The result of each trial: sum(coefficient × draw), left to right, as the script adds it. */
const resultsOf = (draws: number[][], coefficients: number[], count: number): number[] =>
  Array.from({ length: count }, (_trial, trial) => coefficients.reduce((sum, coefficient, input) => sum + coefficient * (draws[input]?.[trial] ?? 0), 0));

const nullable = (value: unknown): number | null => (value === null ? null : Number(value));

describe("simulation summaries against numpy and scipy", () => {
  const cases = listIn(fixture, "summaries");
  it("has the fixture's cases", () => assert.ok(cases.length > 0));
  cases.forEach((each, index) => {
    const [seed, count] = [numberIn(each, "seed"), numberIn(each, "count")];
    it(`case ${index}: seed ${seed}, ${count} trials`, () => {
      const draws = simulationDraws(seed, inputsOf(each), count);
      const results = resultsOf(draws, numbersIn(each, "coefficients"), count);
      const sorted = results.toSorted((a, b) => a - b);
      const sd = isRecord(each) ? nullable(each["sd"]) : null;
      const tolerance = isRecord(each) && each["exact"] === true ? 0 : SUMMARY_CLOSE;
      assert.ok(close(numpyMean(results), numberIn(each, "mean"), tolerance), `mean ${numpyMean(results)}`);
      assert.ok(sd === null ? Number.isNaN(sampleSd(results)) : close(sampleSd(results), sd, tolerance), `sd ${sampleSd(results)}, numpy ${sd}`);
      const expectedPercentiles = numbersIn(each, "percentileValues");
      numbersIn(each, "percentiles").forEach((percent, at) =>
        assert.ok(close(percentileOfSorted(sorted, percent), expectedPercentiles[at] ?? Number.NaN, tolerance), `${percent}%`),
      );
      const [belowShares, aboveShares] = [numbersIn(each, "belowShares"), numbersIn(each, "aboveShares")];
      numbersIn(each, "below").forEach((threshold, at) => assert.equal(shareBeyond(results, threshold, false), belowShares[at]));
      numbersIn(each, "above").forEach((threshold, at) => assert.equal(shareBeyond(results, threshold, true), aboveShares[at]));
      listIn(each, "spearman").forEach((expected, input) => {
        const rho = count < 2 ? null : spearman(draws[input] ?? [], results);
        const scipy = nullable(expected);
        assert.ok(rho === null || scipy === null ? rho === scipy : close(rho, scipy, SUMMARY_CLOSE), `input ${input}: ${rho}, scipy ${scipy}`);
      });
    });
  });
});
