// Monte Carlo simulation as presentSpreadsheet tells the agent that asked: the issue's example (numpy 2.5.2,
// scipy 1.18.1), every way a simulation is refused or cut short, and the sample mean of generated linear
// models against the analytic mean. Rerun with SIMULATION_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { askedSimulations, type SimulationRequest } from "../../src/core/askedSimulations.js";
import { SIMULATE_REQUESTS, SIMULATION_CELL_CALCULATIONS, simulationCells, simulationCellsNote } from "../../src/core/simulationCells.js";
import { executeSpreadsheet } from "../../src/core/plugin.js";
import type { Distribution } from "../../src/engine/functions/numpy-legacy-draws-math.js";
import type { SpreadsheetArgs, SpreadsheetSheet } from "../../src/core/types.js";
import { seededRandom, type Random } from "../engine/seededRandom.js";
import { sheet, type Written } from "./writtenSheet.js";

const requestOf = (raw: Record<string, unknown>): SimulationRequest => {
  const { requests, problems } = askedSimulations([raw]);
  const [request] = requests;
  if (request === undefined) throw new Error(problems.join(" "));
  return request;
};
const simulationOf = (sheets: SpreadsheetSheet[], raw: Record<string, unknown>): string => simulationCells(sheets, [requestOf(raw)])[0] ?? "";

const PROFIT = [sheet("S", [[1000], [10], [5.5], [2000], ["=A1*(A2-A3)-A4"]])];
type SimulateArgs = NonNullable<SpreadsheetArgs["simulate"]>[number];

const ISSUE_INPUTS: SimulateArgs["inputs"] = [
  { cell: "A1", distribution: "normal", mean: 1000, sd: 100 },
  { cell: "A2", distribution: "triangular", low: 8, mode: 10, high: 13 },
  { cell: "A3", distribution: "uniform", low: 5, high: 6 },
];
const ISSUE: SimulateArgs = { cells: ["A5"], inputs: ISSUE_INPUTS, trials: 10000, seed: 42, below: [2000] };

const HEAD = (cells: string, trials: number, seed: number): string =>
  `Simulation of ${cells} over ${trials} trials with seed ${seed}, each input drawn as numpy's RandomState(${seed}) draws it, all of one input's draws before the next; the workbook is unchanged:`;

describe("a simulation", () => {
  it("is the issue's example: numpy's mean, sd, percentiles and share, and scipy's Spearman order", () => {
    const text = simulationOf(PROFIT, ISSUE);
    const [head, stats, ranks] = text.split("\n");
    assert.equal(head, HEAD("S!A5", 10000, 42));
    assert.equal(
      stats,
      "  - S!A5: mean 2860.32037931105, sd 1185.41955751449; percentiles 5%: 1031.55103431007, 50%: 2794.16679525487, 95%: 4899.90595518852; below 2000: 0.2554",
    );
    assert.match(
      ranks ?? "",
      /^ {2}- S!A5 against each input, Spearman's correlation, strongest first: S!A2 0\.87587847341878\d, S!A1 0\.38250165098101\d, S!A3 -0\.25436193773961\d$/,
    );
  });

  it("reports several results, shares above, chosen percentiles, and an input that does not move a result", () => {
    const sheets = [sheet("S", [[1], [2], ["=A1*2"], ["=A1+A2"]])];
    const text = simulationOf(sheets, {
      cells: ["A3", "A4"],
      inputs: [
        { cell: "A1", distribution: "discrete", values: [1, 2, 3], probabilities: [0.2, 0.5, 0.3] },
        { cell: "A2", distribution: "uniform", low: 4, high: 4 },
      ],
      trials: 50,
      seed: 7,
      percentiles: [0, 100],
      above: [4],
    });
    assert.match(text, /\n {2}- S!A3: mean [\d.]+, sd [\d.]+; percentiles 0%: 2, 100%: 6; above 4: [\d.]+\n/);
    assert.match(text, /\n {2}- S!A3 against each input, Spearman's correlation, strongest first: S!A1 1, S!A2 none \(constant\)\n/);
    assert.match(text, /\n {2}- S!A4 against each input, Spearman's correlation, strongest first: S!A1 1, S!A2 none \(constant\)$/);
  });

  it("counts the trials where a result is not a number and leaves them out", () => {
    const sheets = [sheet("S", [[1], ["=1/A1"]])];
    const text = simulationOf(sheets, {
      cells: ["A2"],
      inputs: [{ cell: "A1", distribution: "discrete", values: [0, 2], probabilities: [0.5, 0.5] }],
      trials: 40,
    });
    const zeros = Number(/ (\d+) of 40 trials not a number \(#DIV\/0! \d+\), left out of its statistics/.exec(text)?.[1]);
    assert.ok(zeros > 0 && zeros < 40, text);
    assert.match(text, /S!A2: mean 0\.5, sd 0; percentiles 5%: 0\.5, 50%: 0\.5, 95%: 0\.5\n/);
    assert.match(text, /strongest first: S!A1 none \(constant\)$/);
  });

  it("says when no trial gave a number", () => {
    const sheets = [sheet("S", [[1], ["=1/A1"], ['=IF(A1>0,NA(),"x")']])];
    const text = simulationOf(sheets, { cells: ["A2"], inputs: [{ cell: "A1", distribution: "normal", mean: 0, sd: 0 }], trials: 3 });
    assert.equal(text, `${HEAD("S!A2", 3, 0)}\n  - S!A2: no trial gave a number; 3 of 3 trials not a number (#DIV/0! 3), left out of its statistics`);
    const mixed = simulationOf(sheets, {
      cells: ["A3"],
      inputs: [{ cell: "A1", distribution: "discrete", values: [-1, 1], probabilities: [0.5, 0.5] }],
      trials: 20,
    });
    assert.match(mixed, /no trial gave a number; 20 of 20 trials not a number \((#N\/A \d+, "x" \d+|"x" \d+, #N\/A \d+)\)/);
  });

  it("gives an sd only from two trials", () => {
    assert.match(simulationOf(PROFIT, { ...ISSUE, trials: 1 }), /S!A5: mean [\d.]+, sd needs two trials; percentiles /);
  });

  it("is refused for a result without a formula and for inputs that cannot be drawn into", () => {
    assert.equal(simulationOf(PROFIT, { ...ISSUE, cells: ["A1"] }), "Simulation not run: S!A1 holds no formula, so no input moves it.");
    assert.equal(simulationOf(PROFIT, { ...ISSUE, inputs: [{ ...ISSUE_INPUTS[0], cell: "A5" }] }), "Simulation not run: S!A5 is both a result and an input.");
    assert.equal(
      simulationOf(PROFIT, { ...ISSUE, inputs: [ISSUE_INPUTS[0], { ...ISSUE_INPUTS[1], cell: "S!A1" }] }),
      "Simulation not run: S!A1 is given as an input twice.",
    );
    assert.equal(
      simulationOf([sheet("S", [[1, "=A1", "=B1*2"]])], { cells: ["C1"], inputs: [{ ...ISSUE_INPUTS[0], cell: "B1" }] }),
      "Simulation not run: S!B1 holds a formula; a simulation changes a cell that holds a number.",
    );
    assert.equal(
      simulationOf([sheet("S", [["x", "=LEN(A1)"]])], { cells: ["B1"], inputs: [{ ...ISSUE_INPUTS[0], cell: "A1" }] }),
      "Simulation not run: S!A1 holds text, not a number.",
    );
    assert.equal(simulationOf(PROFIT, { ...ISSUE, cells: ["Nope!A1"] }), 'Simulation not run: Nope!A1: the workbook has no sheet named "Nope".');
    assert.equal(
      simulationOf(PROFIT, { ...ISSUE, inputs: [{ ...ISSUE_INPUTS[0], cell: "A1:A2" }] }),
      'Simulation not run: "A1:A2" is not one cell such as Summary!B4.',
    );
  });

  it("draws into a blank input cell", () => {
    assert.match(
      simulationOf([sheet("S", [["", "=A1*2"]])], { cells: ["B1"], inputs: [{ cell: "A1", distribution: "uniform", low: 1, high: 1 }], trials: 5 }),
      /S!B1: mean 2, sd 0;/,
    );
  });
});

/** A column of `count` ones and, under it, their sum: a workbook of count + 1 cells. */
const column = (count: number): SpreadsheetSheet[] => [sheet("S", [...Array.from({ length: count }, (): Written[] => [1]), [`=SUM(A1:A${count})`]])];

describe("the limits", () => {
  it("cut the trials to the cell calculations a simulation may do, say so, and keep numpy's first trials", () => {
    const count = 99;
    const sheets = column(count);
    const allowed = Math.floor(SIMULATION_CELL_CALCULATIONS / (count + 1));
    const told = { cells: 0, recalculations: 0 };
    const meter = (cells: number): void => {
      told.cells += cells;
      told.recalculations += 1;
    };
    const request = requestOf({ cells: [`A${count + 1}`], inputs: [{ cell: "A1", distribution: "normal", mean: 0, sd: 1 }], trials: 10000, seed: 3 });
    const [text = ""] = simulationCells(sheets, [request], undefined, meter);
    assert.equal(told.recalculations, allowed);
    assert.ok(told.cells <= SIMULATION_CELL_CALCULATIONS);
    assert.ok(text.startsWith(HEAD(`S!A${count + 1}`, allowed, 3)), text);
    assert.ok(
      text.endsWith(
        `\n  - ${allowed} of 10000 trials ran: at most ${SIMULATION_CELL_CALCULATIONS} cell calculations a simulation and each trial recalculates ${count + 1} cells; the draws are numpy's for 10000 trials, so these are its first ${allowed}`,
      ),
      text,
    );
  });

  it("count the cells a trial's copy holds once a far input is written, not only those stored", () => {
    const farColumn = 16384;
    const told = { cells: 0, recalculations: 0 };
    const meter = (cells: number): void => {
      told.cells += cells;
      told.recalculations += 1;
    };
    const request = requestOf({ cells: ["A1"], inputs: [{ cell: "XFD1", distribution: "uniform", low: 1, high: 2 }], trials: 10000 });
    const [text = ""] = simulationCells([sheet("S", [["=XFD1*2"]])], [request], undefined, meter);
    assert.equal(told.recalculations, Math.floor(SIMULATION_CELL_CALCULATIONS / farColumn));
    assert.ok(told.cells <= SIMULATION_CELL_CALCULATIONS);
    assert.match(text, new RegExp(`each trial recalculates ${farColumn} cells;`));
  });

  it("run none on a workbook larger than the bound", () => {
    const sheets = [sheet("S", [[1, "=A1"], ...Array.from({ length: SIMULATION_CELL_CALCULATIONS / 2 }, (): Written[] => [0, 0])])];
    assert.match(
      simulationOf(sheets, { cells: ["B1"], inputs: [ISSUE_INPUTS[0]] }),
      /^Simulation not run: each trial recalculates \d+ cells, more than the 200000 cell calculations a simulation may do\.$/,
    );
  });

  it("run at most SIMULATE_REQUESTS and count the rest", () => {
    const request = requestOf({ ...ISSUE, trials: 2 });
    const lines = simulationCells(
      PROFIT,
      Array.from({ length: SIMULATE_REQUESTS + 1 }, () => request),
    );
    assert.equal(lines.length, SIMULATE_REQUESTS + 1);
    assert.equal(lines.at(-1), `1 more simulation(s) not run: at most ${SIMULATE_REQUESTS} a reply.`);
  });
});

describe("the reply", () => {
  it("carries them from presentSpreadsheet, the workbook unchanged, names a malformed request, and is unchanged when none is asked", async () => {
    const sheets = structuredClone(PROFIT);
    const result = await executeSpreadsheet({}, { title: "T", sheets, simulate: [{ ...ISSUE, trials: 20 }] });
    assert.match(result.message, /\nSimulations asked for:\n- Simulation of S!A5 over 20 trials with seed 42, /);
    assert.deepEqual(sheets, PROFIT);
    const malformed: Record<string, unknown> = { simulate: [{ cells: ["A5"], inputs: [{ cell: "A1", distribution: "normal", mean: 1, sd: -1 }] }] };
    const refused = await executeSpreadsheet({}, { title: "T", sheets: structuredClone(PROFIT), ...malformed });
    assert.match(refused.message, /simulate entry 1: input 1: "sd" is -1, below 0\./);
    const plain = await executeSpreadsheet({}, { title: "T", sheets: structuredClone(PROFIT) });
    const empty = await executeSpreadsheet({}, { title: "T", sheets: structuredClone(PROFIT), simulate: [] });
    assert.equal(empty.message, plain.message);
    assert.doesNotMatch(plain.message, /Simulation/);
    assert.equal(simulationCellsNote([]), "");
  });
});

const SEED = Number(process.env["SIMULATION_SEED"] ?? Date.now() % 1_000_000) || 1;
const MODELS = 6;
const TRIALS = 500;
/** Standard errors the sample mean may stray from the analytic mean; past this a fixed seed fails one run in millions. */
const STANDARD_ERRORS = 5;
const SPREAD = 100;

/** A distribution with its analytic mean. */
function distributionWithMean(random: Random): { given: Distribution; mean: number } {
  const [a, b, c] = [random() * SPREAD, random() * SPREAD, random() * SPREAD].toSorted((x, y) => x - y).map((value) => value - SPREAD / 2);
  const low = a ?? 0;
  const [mode, high] = [b ?? low, c ?? low];
  const kinds: { given: Distribution; mean: number }[] = [
    { given: { distribution: "normal", mean: mode, sd: high - low }, mean: mode },
    { given: { distribution: "uniform", low, high }, mean: (low + high) / 2 },
    { given: { distribution: "triangular", low, mode, high }, mean: (low + mode + high) / 3 },
    { given: { distribution: "lognormal", mean: mode / SPREAD, sigma: 0.5 }, mean: Math.exp(mode / SPREAD + 0.125) },
    { given: { distribution: "discrete", values: [low, mode, high], probabilities: [0.25, 0.25, 0.5] }, mean: low / 4 + mode / 4 + high / 2 },
  ];
  return kinds[Math.floor(random() * kinds.length)] ?? { given: { distribution: "uniform", low, high }, mean: (low + high) / 2 };
}

describe(`simulations of generated linear models (seed ${SEED})`, () => {
  it("give a sample mean within a few standard errors of the analytic mean", () => {
    const random = seededRandom(SEED);
    Array.from({ length: MODELS }).forEach((_, round) => {
      const inputs = Array.from({ length: 1 + Math.floor(random() * 4) }, () => distributionWithMean(random));
      const coefficients = inputs.map(() => Math.round((random() - 0.5) * 20) || 1);
      const formula = `=${coefficients.map((c, at) => `(${c})*A${at + 1}`).join("+")}+7`;
      const sheets = [sheet("S", [...inputs.map((): Written[] => [0]), [formula]])];
      const seed = Math.floor(random() * 1000);
      const raw = { cells: [`A${inputs.length + 1}`], inputs: inputs.map(({ given }, at) => ({ cell: `A${at + 1}`, ...given })), trials: TRIALS, seed };
      const text = simulationOf(sheets, raw);
      const [, mean = "", sd = ""] = /: mean (\S+), sd (\S+);/.exec(text) ?? [];
      const analytic = inputs.reduce((sum, { mean: inputMean }, at) => sum + (coefficients[at] ?? 0) * inputMean, 7);
      const label = `seed ${SEED} round ${round}: ${formula}, ${JSON.stringify(raw.inputs)}, numpy seed ${seed}: mean ${mean}, analytic ${analytic}`;
      assert.ok(Math.abs(Number(mean) - analytic) <= (STANDARD_ERRORS * Number(sd)) / Math.sqrt(TRIALS) + 1e-9 * Math.abs(analytic), label);
    });
  });
});
