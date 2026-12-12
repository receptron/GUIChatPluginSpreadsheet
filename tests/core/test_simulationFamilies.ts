// Simulate's gamma, weibull, expon, beta, PERT and empirical inputs: reading their fields both ways, the draws
// numpy takes no double for, a range's numbers, and a whole simulation against numpy 2.5.2 and scipy 1.18.1.
// The property tests print their seed; rerun one with SIMULATION_FAMILY_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { askedSimulations } from "../../src/core/askedSimulations.js";
import { distributionOf } from "../../src/core/simulationDistributions.js";
import { randomState, pertShapes } from "../../src/engine/functions/numpy-legacy-draws-math.js";
import { betaDraw, standardGamma, weibullDraw, type FamilyStream } from "../../src/engine/functions/numpy-legacy-families-math.js";
import { simulationDraws } from "../../src/core/simulationDraws.js";
import { simulationCells } from "../../src/core/simulationCells.js";
import { sourceNumbers } from "../../src/core/simulationSource.js";
import { calculatedWorkbook } from "../../src/core/workbookCells.js";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.js";
import { MAX_RANGE_CELLS } from "../../src/core/rangeValues.js";
import { seededRandom } from "../engine/seededRandom.js";
import { sheet } from "./writtenSheet.js";

const read = (fields: Record<string, unknown>): unknown => distributionOf(fields);

describe("a gamma, weibull, expon, beta or PERT input", () => {
  it("reads its fields, with loc 0 and scale 1 when left out", () => {
    assert.deepEqual(read({ distribution: "gamma", a: 2.1, scale: 3 }), { distribution: "gamma", a: 2.1, scale: 3, loc: 0 });
    assert.deepEqual(read({ distribution: "weibull", c: 1.5, loc: -2 }), { distribution: "weibull", c: 1.5, scale: 1, loc: -2 });
    assert.deepEqual(read({ distribution: "expon" }), { distribution: "expon", scale: 1, loc: 0 });
    assert.deepEqual(read({ distribution: "beta", a: 0.5, b: 2, loc: 1, scale: 4 }), { distribution: "beta", a: 0.5, b: 2, loc: 1, scale: 4 });
    assert.deepEqual(read({ distribution: "pert", low: 8, mode: 8, high: 13 }), { distribution: "pert", low: 8, mode: 8, high: 13 });
  });

  it("takes numpy's zeros: a shape or scale of 0", () => {
    assert.deepEqual(read({ distribution: "gamma", a: 0, scale: 0 }), { distribution: "gamma", a: 0, scale: 0, loc: 0 });
    assert.deepEqual(read({ distribution: "weibull", c: 0 }), { distribution: "weibull", c: 0, scale: 1, loc: 0 });
  });

  it("refuses what numpy refuses, one line per field", () => {
    assert.deepEqual(read({ distribution: "gamma", a: -1, scale: -2 }), ['"a" is -1, below 0', '"scale" is -2, below 0']);
    assert.deepEqual(read({ distribution: "weibull", c: -0.5 }), ['"c" is -0.5, below 0']);
    assert.deepEqual(read({ distribution: "expon", scale: -1 }), ['"scale" is -1, below 0']);
    assert.deepEqual(read({ distribution: "beta", a: 0, b: -1 }), ['"a" is 0, not above 0', '"b" is -1, not above 0']);
    assert.deepEqual(read({ distribution: "pert", low: 3, mode: 3, high: 3 }), ['"low" 3 is not below "high" 3']);
    assert.deepEqual(read({ distribution: "pert", low: 1, mode: 5, high: 3 }), ['"mode" 5 is outside [1, 3]']);
  });

  it("names every missing or non-finite field, the optional ones too", () => {
    assert.deepEqual(read({ distribution: "gamma", scale: "3", loc: Number.NaN }), [
      '"a" is missing, not a finite number',
      '"loc" is the number NaN, not a finite number',
      '"scale" is the text "3", not a finite number',
    ]);
    assert.deepEqual(read({ distribution: "beta", a: 1 }), ['"b" is missing, not a finite number']);
    assert.deepEqual(read({ distribution: "pert", low: 1, high: Number.POSITIVE_INFINITY }), [
      '"mode" is missing, not a finite number',
      '"high" is the number Infinity, not a finite number',
    ]);
  });
});

describe("an empirical input", () => {
  it("keeps its range's text, trimmed", () => {
    assert.deepEqual(read({ distribution: "empirical", source: " Data!C2:C500 " }), { distribution: "empirical", source: "Data!C2:C500" });
  });

  it("is refused without a range's text", () => {
    assert.deepEqual(read({ distribution: "empirical" }), ['"source" is missing, not a range such as Data!C2:C500']);
    assert.deepEqual(read({ distribution: "empirical", source: " " }), ['"source" is the text " ", not a range such as Data!C2:C500']);
    assert.deepEqual(read({ distribution: "empirical", source: ["A1"] }), ['"source" is a list, not a range such as Data!C2:C500']);
  });
});

/** A stream that fails the test if a draw takes anything from it. */
const untouched: FamilyStream = {
  double: () => assert.fail("drew a double"),
  gauss: () => assert.fail("drew a normal"),
};

describe("the families' draws", () => {
  it("take nothing from the stream where numpy takes nothing: gamma at shape 0, weibull at c 0", () => {
    assert.equal(standardGamma(untouched, 0), 0);
    assert.equal(weibullDraw(untouched, 0), 0);
  });

  it("take an empirical draw from one value without a word, as randint(0, 1) does", () => {
    const stream = randomState(5);
    const [one, next] = simulationDraws(
      5,
      [
        { distribution: "empirical", values: [7] },
        { distribution: "uniform", low: 0, high: 1 },
      ],
      3,
    );
    assert.deepEqual(one, [7, 7, 7]);
    assert.deepEqual(next, [stream.double(), stream.double(), stream.double()]);
  });

  it("give PERT's shapes 1 + 4 times each side's share, summing to 6", () => {
    assert.deepEqual(pertShapes(8, 10, 13), [1 + 8 / 5, 1 + 12 / 5]);
    assert.deepEqual(pertShapes(0, 0, 1), [1, 5]);
    assert.deepEqual(pertShapes(0, 1, 1), [5, 1]);
  });

  it("fall where each family lives, over generated parameters (seed printed)", () => {
    const seed = Number(process.env["SIMULATION_FAMILY_SEED"] ?? Date.now() % 1_000_000);
    console.log(`SIMULATION_FAMILY_SEED=${seed}`);
    const random = seededRandom(seed);
    Array.from({ length: 200 }, () => {
      const [a, b] = [random() * 5 + 0.01, random() * 5 + 0.01];
      const stream = randomState(Math.floor(random() * 2 ** 32));
      const x = betaDraw(stream, a, b);
      assert.ok(x >= 0 && x <= 1, `beta(${a}, ${b}) drew ${x}`);
      assert.ok(standardGamma(stream, a) >= 0, `gamma(${a})`);
      const data = Array.from({ length: 1 + Math.floor(random() * 40) }, () => Math.round(random() * 100));
      const [drawn = [], pert = []] = simulationDraws(
        Math.floor(random() * 1000),
        [
          { distribution: "empirical", values: data },
          { distribution: "pert", low: -a, mode: 0, high: b },
        ],
        50,
      );
      assert.ok(
        drawn.every((value) => data.includes(value)),
        `seed ${seed}: an empirical draw outside its data`,
      );
      assert.ok(
        pert.every((value) => value >= -a && value <= b),
        `seed ${seed}: a PERT draw outside [${-a}, ${b}]`,
      );
    });
  });
});

const DATA = sheet("Data", [["x"], [3], [1], ["", 99], [4], [true], [1], ["n/a"], [5]]);
const workbookOf = (sheets: ReturnType<typeof sheet>[]) => calculatedWorkbook(sheets, NO_CUSTOM_FUNCTIONS);

describe("a source range's numbers", () => {
  it("are the range's numbers row by row, text, logicals and blanks left out", () => {
    assert.deepEqual(sourceNumbers(workbookOf([DATA]), "Data!A1:A9"), [3, 1, 4, 1, 5]);
    assert.deepEqual(sourceNumbers(workbookOf([DATA]), "Data!A2:B4"), [3, 1, 99]);
    assert.deepEqual(sourceNumbers(workbookOf([DATA]), "Data!A1:A100"), [3, 1, 4, 1, 5]);
    assert.deepEqual(sourceNumbers(workbookOf([sheet("S", [[1, "=A1*2"]])]), "B1"), [2]);
  });

  it("say why a range gives nothing", () => {
    const workbook = workbookOf([DATA]);
    assert.equal(sourceNumbers(workbook, "Data!A1"), "Data!A1 holds no number to draw from");
    assert.equal(sourceNumbers(workbook, "Data!Z1:Z9"), "Data!Z1:Z9 holds no number to draw from");
    assert.equal(sourceNumbers(workbook, "Nope!A1:A3"), 'Nope!A1:A3: the workbook has no sheet named "Nope"');
    assert.equal(sourceNumbers(workbook, "not a range"), '"not a range" is not a range such as Data!C2:C500');
    assert.equal(sourceNumbers(workbook, "Data!A1:B60000"), `"Data!A1:B60000" has 120000 cells; a source may have at most ${MAX_RANGE_CELLS}`);
  });
});

const MODEL = sheet("S", [[1], [1], [1], [1], ["=A1+A2*A3-A4"], [], [], [3], [1], [4], [1], [5]]);
const simulate = (sheets: ReturnType<typeof sheet>[], raw: Record<string, unknown>): string => {
  const { requests, problems } = askedSimulations([raw]);
  assert.deepEqual(problems, []);
  return simulationCells(sheets, requests)[0] ?? "";
};
const FOUR_INPUTS = [
  { cell: "A1", distribution: "gamma", a: 2.1, scale: 3 },
  { cell: "A2", distribution: "empirical", source: "A8:A12" },
  { cell: "A3", distribution: "weibull", c: 1.5, scale: 2, loc: 1 },
  { cell: "A4", distribution: "pert", low: 8, mode: 10, high: 13 },
];

describe("a simulation drawing from these families", () => {
  it("is numpy's: gamma, a range, weibull and PERT on one RandomState(42) stream", () => {
    const [, stats, ranks] = simulate([MODEL], { cells: ["A5"], inputs: FOUR_INPUTS, trials: 1000, seed: 42, below: [10] }).split("\n");
    assert.match(
      stats ?? "",
      /^ {2}- S!A5: mean 4\.313203245667\d+, sd 7\.176601512174\d+; percentiles 5%: -5\.545585922395\d+, 50%: 3\.05653117640\d+, 95%: 17\.46003123769\d+; below 10: 0\.782$/,
    );
    assert.match(ranks ?? "", /strongest first: S!A2 0\.627562706710\d+, S!A1 0\.561714153714\d+, S!A3 0\.399666603666\d+, S!A4 -0\.125747069747\d+$/);
  });

  it("is not run when the range gives nothing to draw", () => {
    const inputs = [{ cell: "A2", distribution: "empirical", source: "A20:A30" }];
    assert.equal(simulate([MODEL], { cells: ["A5"], inputs }), "Simulation not run: A20:A30 holds no number to draw from.");
  });
});
