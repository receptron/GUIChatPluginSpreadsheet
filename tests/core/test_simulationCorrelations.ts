// Correlated simulation inputs: Iman-Conover keeps each input's numpy draws and reorders them toward the asked
// Spearman correlation; the request's correlations read both ways; and the reply. The generated cases print
// their seed; rerun one with SIMULATION_CORRELATION_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { askedSimulations, SIMULATION_ASKED } from "../../src/core/askedSimulations.js";
import { imanConover, ranksOf, scoreCorrelation } from "../../src/core/imanConover.js";
import { correlatedDraws, inconsistency, targetMatrix, type InputPair } from "../../src/core/simulationCorrelations.js";
import { simulationCells } from "../../src/core/simulationCells.js";
import type { Distribution } from "../../src/engine/functions/numpy-legacy-draws-math.js";
import { simulationDraws } from "../../src/core/simulationDraws.js";
import { spearman } from "../../src/core/simulationStats.js";
import { seededRandom } from "../engine/seededRandom.js";
import { sheet } from "./writtenSheet.js";

/** How far a drawn Spearman correlation may sit from the asked one: a sampling error's few standard errors. */
const SPEARMAN_SLACK = 1.5;
const GENERATED_CASES = 30;

const seed = Number(process.env["SIMULATION_CORRELATION_SEED"] ?? Date.now() % 1_000_000);
console.log(`SIMULATION_CORRELATION_SEED=${seed}`);

describe("Iman-Conover's pieces", () => {
  it("ranks from 0, ties in the order given", () => {
    assert.deepEqual(ranksOf([3, 1, 2, 1]), [3, 0, 2, 1]);
    assert.deepEqual(ranksOf([]), []);
  });

  it("asks the scores for 2 sin(πρ/6), odd in ρ, 0 at 0 and 1 at 1 to the last bit or so", () => {
    assert.equal(scoreCorrelation(0), 0);
    assert.equal(scoreCorrelation(-0.6), -scoreCorrelation(0.6));
    assert.ok(Math.abs(scoreCorrelation(1) - 1) <= Number.EPSILON);
    assert.ok(scoreCorrelation(0.6) > 0.6);
  });

  it("gives up with fewer trials than inputs, whose scores cannot be factored", () => {
    const identity = [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ];
    assert.equal(
      imanConover(
        [
          [1, 2],
          [3, 4],
          [5, 6],
        ],
        identity,
      ),
      null,
    );
  });
});

/** Positive-definite pairs among `count` inputs, drawn at random. */
function randomPairs(random: () => number, count: number): InputPair[] {
  const pairs = Array.from({ length: count }, (_row, first) =>
    Array.from({ length: count - first - 1 }, (_col, offset) => ({ first, second: first + 1 + offset })),
  )
    .flat()
    .filter(() => random() < 0.7)
    .map((pair) => Object.assign({}, pair, { rho: Math.round((random() * 1.6 - 0.8) * 100) / 100 }));
  return inconsistency(pairs) === null ? pairs : [];
}

const INPUT_KINDS: Distribution[] = [
  { distribution: "normal", mean: 0, sd: 1 },
  { distribution: "gamma", a: 2, scale: 3, loc: 0 },
  { distribution: "uniform", low: -1, high: 4 },
  { distribution: "lognormal", mean: 0, sigma: 1 },
];

describe("correlated draws, generated (seed printed)", () => {
  it(`keep every input's numpy draws and near the asked Spearman correlation (SIMULATION_CORRELATION_SEED=${seed})`, () => {
    const random = seededRandom(seed);
    Array.from({ length: GENERATED_CASES }, () => {
      const count = 2 + Math.floor(random() * 3);
      const trials = [200, 1000, 3000][Math.floor(random() * 3)] ?? 1000;
      const pairs = randomPairs(random, count);
      const inputs = Array.from({ length: count }, () => INPUT_KINDS[Math.floor(random() * INPUT_KINDS.length)] ?? { distribution: "normal", mean: 0, sd: 1 });
      const independent = simulationDraws(Math.floor(random() * 2 ** 32), inputs, trials);
      const drawn = correlatedDraws(independent, pairs) ?? [];
      drawn.forEach((column, at) =>
        assert.deepEqual(
          column.toSorted((a, b) => a - b),
          (independent[at] ?? []).toSorted((a, b) => a - b),
          `seed ${seed}`,
        ),
      );
      pairs.forEach((pair) => {
        const rho = spearman(drawn[pair.first] ?? [], drawn[pair.second] ?? []) ?? Number.NaN;
        assert.ok(Math.abs(rho - pair.rho) <= SPEARMAN_SLACK / Math.sqrt(trials), `seed ${seed}: asked ${pair.rho}, drew ${rho} over ${trials}`);
      });
    });
  });

  it("leaves inputs in no pair exactly where numpy drew them, and no pair at all leaves everything", () => {
    const independent = simulationDraws(
      7,
      [INPUT_KINDS[0] ?? { distribution: "expon", scale: 1, loc: 0 }, { distribution: "expon", scale: 1, loc: 0 }, { distribution: "expon", scale: 2, loc: 0 }],
      100,
    );
    const drawn = correlatedDraws(independent, [{ first: 0, second: 2, rho: 0.5 }]) ?? [];
    assert.deepEqual(drawn[1], independent[1]);
    // The first correlated input is the one the others are ordered against: Cholesky's first row is its own.
    assert.deepEqual(drawn[0], independent[0]);
    assert.notDeepEqual(drawn[2], independent[2]);
    assert.equal(correlatedDraws(independent, []), independent);
  });
});

describe("correlations that cannot hold together", () => {
  it("are those whose matrix is not positive definite", () => {
    const contradicting = [
      { first: 0, second: 1, rho: 0.9 },
      { first: 1, second: 2, rho: 0.9 },
      { first: 0, second: 2, rho: -0.9 },
    ];
    assert.match(inconsistency(contradicting) ?? "", /cannot hold together/);
    assert.equal(inconsistency([{ first: 0, second: 1, rho: 1 }]), null);
    assert.equal(inconsistency([{ first: 0, second: 1, rho: -1 }]), null);
    assert.equal(inconsistency([]), null);
  });

  it("put 0 where a pair is not given, over the named inputs only", () => {
    assert.deepEqual(targetMatrix([{ first: 1, second: 3, rho: 0 }]), [
      [1, 0],
      [0, 1],
    ]);
    assert.equal(targetMatrix([{ first: 0, second: 4, rho: 0.5 }]).length, 2);
  });
});

const NORMAL = { cell: "A1", distribution: "normal", mean: 0, sd: 1 };
const problemsOf = (correlations: unknown): string[] => askedSimulations([{ cells: ["A5"], inputs: [NORMAL], correlations }]).problems;

describe("a simulate request's correlations", () => {
  it("are none by default, and kept as given", () => {
    assert.deepEqual(askedSimulations([{ cells: ["A5"], inputs: [NORMAL] }]).requests[0]?.correlations, []);
    const given = [{ cells: ["A1", "A2"], rho: -1 }];
    assert.deepEqual(askedSimulations([{ cells: ["A5"], inputs: [NORMAL], correlations: given }]).requests[0]?.correlations, given);
  });

  it("are refused when an entry is not two cells and a rho from -1 to 1", () => {
    const should = `not a list of at most ${SIMULATION_ASKED.correlations} entries such as {"cells": ["Inputs!B2", "Inputs!B3"], "rho": 0.6}, each rho from -1 to 1.`;
    assert.deepEqual(problemsOf({ cells: ["A1", "A2"], rho: 0.5 }), [`simulate entry 1: "correlations" is an object, ${should}`]);
    [
      [{ cells: ["A1"], rho: 0.5 }],
      [{ cells: ["A1", "A2", "A3"], rho: 0.5 }],
      [{ cells: ["A1", 2], rho: 0.5 }],
      [{ cells: ["A1", "A2"], rho: 1.5 }],
      [{ cells: ["A1", "A2"], rho: "0.5" }],
      [{ cells: ["A1", "A2"] }],
      ["A1"],
      Array.from({ length: SIMULATION_ASKED.correlations + 1 }, () => ({ cells: ["A1", "A2"], rho: 0 })),
    ].forEach((correlations) => assert.equal(problemsOf(correlations).length, 1, JSON.stringify(correlations).slice(0, 80)));
  });
});

const MODEL = sheet("S", [[1], [1], [1], ["=A1+A2+A3"]]);
const INPUTS = [
  { cell: "A1", distribution: "gamma", a: 2.1, scale: 3 },
  { cell: "A2", distribution: "normal", mean: 10, sd: 2 },
  { cell: "A3", distribution: "uniform", low: 0, high: 1 },
];
const simulate = (correlations: unknown[], trials = 1000): string => {
  const { requests, problems } = askedSimulations([{ cells: ["A4"], inputs: INPUTS, correlations, trials, seed: 42 }]);
  assert.deepEqual(problems, []);
  return simulationCells([MODEL], requests)[0] ?? "";
};

describe("a simulation with correlated inputs", () => {
  it("reports each pair's asked and drawn Spearman correlation, after the results", () => {
    const lines = simulate([{ cells: ["S!A1", "A2"], rho: 0.6 }]).split("\n");
    assert.match(
      lines.at(-1) ?? "",
      /^ {2}- inputs correlated by Iman-Conover, each keeping numpy's draws in a new order \(Spearman's\): S!A1 and S!A2 asked 0\.6, drawn 0\.5\d+$/,
    );
  });

  it("is not run when a pair names a cell that is not an input, one input twice, or a pair twice", () => {
    assert.equal(simulate([{ cells: ["A1", "B9"], rho: 0.5 }]), "Simulation not run: S!B9 is correlated but is not one of the inputs.");
    assert.equal(simulate([{ cells: ["A1", "S!A1"], rho: 0.5 }]), "Simulation not run: S!A1 is correlated with itself.");
    assert.equal(
      simulate([
        { cells: ["A1", "A2"], rho: 0.5 },
        { cells: ["A2", "A1"], rho: 0.2 },
      ]),
      "Simulation not run: the correlation of S!A1 and S!A2 is given twice.",
    );
    assert.match(simulate([{ cells: ["A1", "Nope!A2"], rho: 0.5 }]), /^Simulation not run: .*no sheet named "Nope"/);
  });

  it("is not run when the pairs contradict each other, or there are too few trials to rearrange them", () => {
    const contradicting = [
      { cells: ["A1", "A2"], rho: 0.9 },
      { cells: ["A2", "A3"], rho: 0.9 },
      { cells: ["A1", "A3"], rho: -0.9 },
    ];
    assert.match(simulate(contradicting), /^Simulation not run: the correlations asked for cannot hold together/);
    assert.equal(
      simulate(
        [
          { cells: ["A1", "A2"], rho: 0.5 },
          { cells: ["A2", "A3"], rho: 0.5 },
        ],
        2,
      ),
      "Simulation not run: 2 trials are too few to rearrange 3 correlated inputs.",
    );
  });
});
