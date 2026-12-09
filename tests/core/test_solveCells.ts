// Solver over a workbook, as presentSpreadsheet answers the agent that asked, checked against
// scipy.optimize (fixtures/solver-reference.json, from tests/tools/generate_solver_reference.py).

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SOLVE_LIMITS, SOLVE_REQUESTS, solveCells, solveCellsNote, type SolveRequest } from "../../src/core/solveCells.js";
import { executeSpreadsheet } from "../../src/core/plugin.js";
import { BRANCH_NODES } from "../../src/core/solver/branchAndBound.js";
import { isRecord } from "../../src/engine/guards.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";
import { sheet } from "./writtenSheet.js";

/** One scipy reference case, as the generator wrote it. */
interface ReferenceCase {
  name: string;
  kind: "linear" | "nonlinear";
  goal: "max" | "min";
  variables: number;
  start: number[];
  objective: string;
  constraints: { lhs: string; op: "<=" | ">=" | "="; rhs: number }[];
  whole: number[];
  binary: number[];
  nonNegative: boolean;
  command: string;
  status: "optimal" | "local" | "infeasible" | "unbounded";
  x?: number[];
  value?: number;
}

const isReferenceCase = (value: unknown): value is ReferenceCase =>
  isRecord(value) && typeof value["name"] === "string" && typeof value["objective"] === "string" && Array.isArray(value["constraints"]);

const CASES: ReferenceCase[] = ((): ReferenceCase[] => {
  const parsed: unknown = JSON.parse(readFileSync(new URL("./fixtures/solver-reference.json", import.meta.url), "utf8"));
  return Array.isArray(parsed) ? parsed.filter(isReferenceCase) : [];
})();

/** A formula with {i} written as the cell holding variable i. */
const inWorkbook = (formula: string): string => `=${formula.replace(/\{(\d+)\}/g, (_, index: string) => `Inputs!A${Number(index) + 1}`)}`;

/** The case as a workbook: the variables down Inputs!A, the objective in Model!A1, each constraint's left side in Model!B. */
function workbookOf(reference: ReferenceCase): SpreadsheetSheet[] {
  const inputs = sheet(
    "Inputs",
    reference.start.map((value) => [value]),
  );
  const model = sheet(
    "Model",
    [inWorkbook(reference.objective), ...reference.constraints.map((constraint) => inWorkbook(constraint.lhs))].map((formula, index) =>
      index === 0 ? [formula, ""] : ["", formula],
    ),
  );
  return [inputs, model];
}

/** The case as a solve request over that workbook. */
function requestOf(reference: ReferenceCase): SolveRequest {
  const marks = [...reference.whole.map((index) => `Inputs!A${index + 1} int`), ...reference.binary.map((index) => `Inputs!A${index + 1} bin`)];
  const constraints = reference.constraints.map((constraint, index) => `Model!B${index + 2} ${constraint.op} ${constraint.rhs}`);
  return {
    objective: "Model!A1",
    goal: reference.goal,
    changing: [`Inputs!A1:A${reference.variables}`],
    constraints: [...constraints, ...marks],
    nonNegative: reference.nonNegative,
  };
}

/** The status phrase each reference status is answered with. */
const STATUS_TEXT: Record<ReferenceCase["status"], RegExp> = {
  optimal: /: optimal \(the model is linear/,
  local: /: a local optimum \(the model is not linear/,
  infeasible: /: no solution: no values of the changing cells meet every constraint/,
  unbounded: /: no optimum: Model!A1 can (grow|fall) without limit/,
};

/** The values the reply gives for the changing cells, and the objective then. */
function answerOf(text: string, variables: number): { x: number[]; value: number } {
  const x = Array.from({ length: variables }, (_, index) => Number(new RegExp(`Inputs!A${index + 1} = (\\S+?)[,;]`).exec(text)?.[1]));
  return { x, value: Number(/Model!A1 is then (\S+)\./.exec(text)?.[1]) };
}

/** How close the objective must come to scipy's: exact arithmetic for a linear model, a local search's precision otherwise. */
const OBJECTIVE_CLOSENESS = { linear: 1e-9, nonlinear: 1e-7 };
const near = (actual: number, expected: number, relative: number): boolean => Math.abs(actual - expected) <= relative * Math.max(1, Math.abs(expected));

describe("solves checked against scipy.optimize", () => {
  it("has the reference cases", () => assert.ok(CASES.length > 0));
  CASES.forEach((reference) => {
    it(`${reference.name} (${reference.command}: ${reference.status})`, () => {
      const text = solveCells(workbookOf(reference), [requestOf(reference)])[0] ?? "";
      assert.match(text, STATUS_TEXT[reference.status], text);
      if (reference.value === undefined) return;
      const answer = answerOf(text, reference.variables);
      assert.ok(near(answer.value, reference.value, OBJECTIVE_CLOSENESS[reference.kind]), `${text}\nscipy: ${reference.value}`);
      assert.match(text, /Every constraint is met\./);
    });
  });
});

/** Excel's Solver sample "Product mix" laid out as a sheet: units in Plan!B2:D2, parts used beside the stock, and the profit. */
const PARTS = [
  ["Chassis", 1, 1, 0, 450],
  ["Picture tube", 1, 0, 0, 250],
  ["Speaker cone", 2, 2, 1, 800],
  ["Power supply", 1, 1, 0, 450],
  ["Electronics", 2, 1, 1, 600],
];
const PRODUCT_MIX: SpreadsheetSheet[] = [
  sheet("Plan", [
    ["", "TV", "Stereo", "Speaker"],
    ["Units", 100, 100, 100],
    ["Profit each", 75, 50, 35],
    ["Profit", "=SUMPRODUCT(B2:D2,B3:D3)"],
  ]),
  sheet(
    "Parts",
    PARTS.map(([name, tv, stereo, speaker, stock], index) => [
      name ?? "",
      tv ?? 0,
      stereo ?? 0,
      speaker ?? 0,
      stock ?? 0,
      `=SUMPRODUCT(B${index + 1}:D${index + 1},Plan!$B$2:$D$2)`,
    ]),
  ),
];
const MIX: SolveRequest = { objective: "Plan!B4", goal: "max", changing: ["Plan!B2:D2"], constraints: ["Parts!F1:F5 <= Parts!E1:E5"] };
const solveOne = (sheets: SpreadsheetSheet[], request: SolveRequest): string => solveCells(sheets, [request])[0] ?? "";

describe("a solve over a sheet laid out as people lay it out", () => {
  it("finds Excel's product mix, with ranges compared cell by cell, and leaves the workbook unchanged", () => {
    const sheets = structuredClone(PRODUCT_MIX);
    const text = solveOne(sheets, MIX);
    assert.match(text, /^Solve: maximise Plan!B4 by changing Plan!B2:D2: optimal \(the model is linear: solved exactly by the simplex method\)\. /);
    assert.match(
      text,
      /Plan!B2 = 200, Plan!C2 = 200, Plan!D2 = 0; Plan!B4 is then 25000\. Every constraint is met\. \d+ calculations\. The workbook is unchanged/,
    );
    assert.deepEqual(sheets, PRODUCT_MIX);
  });

  it("reaches a value, and minimises", () => {
    assert.match(solveOne(PRODUCT_MIX, { ...MIX, goal: "value", value: 15000 }), /: optimal .*Plan!B4 is then 15000\. Every constraint is met\./);
    assert.match(
      solveOne(PRODUCT_MIX, { ...MIX, goal: "min", constraints: [...(MIX.constraints ?? []), "Plan!B2:D2 >= 10"] }),
      /Plan!B2 = 10, Plan!C2 = 10, Plan!D2 = 10; Plan!B4 is then 1600\./,
    );
  });

  it("keeps whole and binary cells whole, by branch and bound", () => {
    const text = solveOne(PRODUCT_MIX, { ...MIX, constraints: ["Parts!F1:F5 <= 333", "Plan!B2:D2 int"] });
    assert.match(text, /with branch and bound over the whole-number cells/);
    const units = ["B2", "C2", "D2"].map((cell) => Number(new RegExp(`Plan!${cell} = (\\S+?)[,;]`).exec(text)?.[1]));
    assert.ok(units.every(Number.isInteger), text);
    assert.match(solveOne(PRODUCT_MIX, { ...MIX, constraints: [...(MIX.constraints ?? []), "Plan!D2 bin"] }), /Plan!D2 = [01]; /);
  });

  it("finds Excel's product mix with diminishing returns as a local optimum", () => {
    const sheets = structuredClone(PRODUCT_MIX);
    const plan = sheets[0];
    if (plan) plan.data[3] = [{ v: "Profit" }, { v: "=75*B2^0.9+50*C2^0.9+35*D2^0.9" }];
    const text = solveOne(sheets, MIX);
    assert.match(text, /: a local optimum \(the model is not linear/);
    assert.match(text, /Plan!B4 is then 14917\.44\d+\. Every constraint is met\./);
  });

  it("says when the values found do not hold in the workbook: a model linear where it was checked, not everywhere", () => {
    const sheets = [sheet("S", [[0, "=IF(A1>5,100,A1)", "=A1"]])];
    const text = solveOne(sheets, { objective: "B1", goal: "max", changing: ["A1"], constraints: ["C1 <= 10"] });
    assert.match(
      text,
      /: no solution confirmed\. The search gave S!A1 = 10, but calculated there the workbook does not hold to it: S!B1 is 100, not the 10 a linear model gives\. The model may not be linear everywhere\./,
    );
  });

  it("takes free cells when nonNegative is false, and a lower bound of a cell's own", () => {
    const sheets = [sheet("S", [[0, 0, "=A1+B1", "=A1-B1"]])];
    assert.match(
      solveOne(sheets, { objective: "C1", goal: "min", changing: ["A1:B1"], constraints: ["D1 = 2", "B1 >= -5"] }),
      /S!A1 = 0, S!B1 = -2; S!C1 is then -2\./,
    );
    assert.match(
      solveOne(sheets, { objective: "C1", goal: "min", changing: ["A1:B1"], constraints: ["D1 = 2", "A1:B1 >= -4"], nonNegative: false }),
      /S!C1 is then -6\./,
    );
  });

  it("calculates the model with the workbook's defined names", () => {
    const named: SpreadsheetSheet = { ...sheet("S", [[0, "=Rate*A1"]]), names: [{ name: "Rate", refersTo: "=3" }] };
    assert.match(solveOne([named], { objective: "B1", goal: "max", changing: ["A1"], constraints: ["A1 <= 10"] }), /S!A1 = 10; S!B1 is then 30\./);
  });
});

describe("a solve that finds nothing says why", () => {
  const sheets = [
    sheet("S", [
      [0, 0, "=A1+B1", "=A1*B1", '=A1&"x"'],
      [0, "", "=C1"],
    ]),
  ];

  it("for constraints no values meet, and an objective without limit", () => {
    assert.match(
      solveOne(sheets, { objective: "C1", goal: "max", changing: ["A1:B1"], constraints: ["C1 <= 4", "A1 >= 5"] }),
      /: no solution: no values of the changing cells meet every constraint \(the model is linear, so none exist\)\. The workbook is unchanged\.$/,
    );
    assert.match(solveOne(sheets, { objective: "C1", goal: "max", changing: ["A1:B1"] }), /: no optimum: S!C1 can grow without limit within the constraints\./);
    assert.match(solveOne(sheets, { objective: "C1", goal: "min", changing: ["A1:B1"], nonNegative: false }), /S!C1 can fall without limit/);
  });

  it("for constraints that contradict each other by less than the feasibility tolerance: the tolerance is for rounding, not a wider set", () => {
    const close = `A1 >= ${1 + SOLVE_LIMITS.feasibility / 2}`;
    assert.match(
      solveOne(sheets, { objective: "C1", goal: "max", changing: ["A1:B1"], constraints: ["A1 <= 1", close, "B1 <= 0"] }),
      /: no solution: no values of the changing cells meet every constraint/,
    );
  });

  it("for whole-number constraints no values meet, though the objective has no limit without them", () => {
    assert.match(
      solveOne(sheets, { objective: "C1", goal: "max", changing: ["A1:B1"], constraints: ["A1 = 0.5", "A1 int"] }),
      /: no solution: no values of the changing cells meet every constraint/,
    );
  });

  it("for an objective that is no number, and whole numbers in a model that is not linear", () => {
    assert.match(
      solveOne(sheets, { objective: "E1", goal: "max", changing: ["A1"] }),
      /: not run: S!E1 or a cell a constraint reads is not a number at the cells' current values\./,
    );
    assert.match(
      solveOne(sheets, { objective: "D1", goal: "max", changing: ["A1:B1"], constraints: ["C1 <= 4", "A1 int"] }),
      /: not run: int and bin constraints need a linear model, and this one is not linear\./,
    );
  });

  it("at the time limit, by the clock given", () => {
    const clock = { now: 0 };
    const tick = (): number => {
      clock.now += SOLVE_LIMITS.timeMs / 4;
      return clock.now;
    };
    const text = solveCells(sheets, [{ objective: "D1", goal: "max", changing: ["A1:B1"], constraints: ["C1 <= 4"] }], undefined, tick)[0] ?? "";
    assert.match(text, new RegExp(`stopped at its limit of ${SOLVE_LIMITS.evaluations} calculations or ${SOLVE_LIMITS.timeMs} ms before settling`));
    const late = (): number => (clock.now += SOLVE_LIMITS.timeMs);
    const linear = solveCells(sheets, [{ objective: "C1", goal: "max", changing: ["A1:B1"], constraints: ["C1 <= 4"] }], undefined, late)[0] ?? "";
    assert.match(linear, new RegExp(`stopped at its limit of ${BRANCH_NODES} linear programs or ${SOLVE_LIMITS.timeMs} ms before the search finished`));
  });
});

describe("a solve that cannot run says so", () => {
  const sheets = [
    sheet("S", [
      [1, "x", "=A1*2", "=A1", true],
      [2, 3, 4],
    ]),
  ];
  const refused = (request: Partial<SolveRequest>): string => solveOne(sheets, { objective: "C1", goal: "max", changing: ["A1"], ...request });

  it("starts from a changing cell's number written as text, and refuses a code", () => {
    const twoPeaks = "=-((A1-3)*(A1-1500))^2";
    const solveFrom = (entered: string | number): string => solveOne([sheet("S", [[entered, twoPeaks]])], { objective: "B1", goal: "max", changing: ["A1"] });
    assert.equal(solveFrom("1,200"), solveFrom(1200));
    assert.notEqual(solveFrom(1200), solveFrom(0));
    assert.equal(solveFrom("007"), "Solve not run: S!A1 holds text, not a number.");
  });

  it("for objective and changing cells that cannot be used", () => {
    assert.equal(refused({ objective: "A2" }), "Solve not run: S!A2 holds no formula, so no changing cell moves it.");
    assert.equal(refused({ changing: ["C1"] }), "Solve not run: S!C1 is both the objective and a changing cell.");
    assert.equal(refused({ changing: ["B1"] }), "Solve not run: S!B1 holds text, not a number.");
    assert.equal(refused({ changing: ["D1"] }), "Solve not run: S!D1 holds a formula; the solver changes a cell that holds a number.");
    assert.equal(refused({ changing: ["E1"] }), "Solve not run: S!E1 holds a value that is not a number, not a number.");
    assert.equal(refused({ changing: ["A1", "a1:a2"] }), "Solve not run: S!A1 is named twice as a changing cell.");
    assert.equal(refused({ changing: [] }), "Solve not run: it names no changing cell.");
    assert.equal(refused({ goal: "value" }), 'Solve not run: the goal "value" needs a "value" to reach.');
  });

  it("for cells and ranges that are not there or too many", () => {
    assert.equal(refused({ objective: "Nope!A1" }), 'Solve not run: the objective: Nope!A1: the workbook has no sheet named "Nope".');
    assert.equal(refused({ objective: "A1:B1" }), "Solve not run: the objective: A1:B1 holds 2 cells; at most 1.");
    assert.equal(refused({ changing: ["A1:A51"] }), `Solve not run: the changing cells: A1:A51 holds 51 cells; at most ${SOLVE_LIMITS.variables}.`);
    assert.equal(refused({ changing: ["Nope!A1:A2"] }), 'Solve not run: the changing cells: Nope!A1:A2: the workbook has no sheet named "Nope".');
    assert.match(refused({ changing: ["XFE1"] }), /^Solve not run: the changing cells: "XFE1" is not a cell: /);
  });

  it("for constraints that cannot be read", () => {
    assert.match(refused({ constraints: ["C1 < 3"] }), /^Solve not run: the constraint "C1 < 3": "C1 < 3" is not a constraint such as /);
    assert.equal(refused({ constraints: ["C1:C2 <= A2:C2"] }), 'Solve not run: the constraint "C1:C2 <= A2:C2": the right side holds 3 cells, the left 2.');
    assert.equal(
      refused({ constraints: ["B2 int"] }),
      'Solve not run: the constraint "B2 int": S!B2 is not a changing cell; int and bin apply to changing cells.',
    );
    assert.equal(
      refused({ constraints: ["C1 <= Nope!A1"] }),
      'Solve not run: the constraint "C1 <= Nope!A1": Nope!A1: the workbook has no sheet named "Nope".',
    );
    assert.equal(
      refused({ constraints: ["C1:C51 <= 1", "C1:C51 >= 0"] }),
      `Solve not run: the constraints come to 102 rows; at most ${SOLVE_LIMITS.constraints}.`,
    );
  });
});

describe("the solves asked for", () => {
  it("are run at most SOLVE_REQUESTS a reply, and listed in the reply", () => {
    const lines = solveCells(
      PRODUCT_MIX,
      Array.from({ length: SOLVE_REQUESTS + 1 }, () => MIX),
    );
    assert.equal(lines.at(-1), `1 more solve(s) not run: at most ${SOLVE_REQUESTS} a reply.`);
    assert.deepEqual(solveCells(PRODUCT_MIX, []), []);
    assert.equal(solveCellsNote([]), "");
    assert.equal(solveCellsNote(["a"]), "\nSolves asked for:\n- a");
  });

  it("come through presentSpreadsheet, the workbook it shows unchanged", async () => {
    const sheets = structuredClone(PRODUCT_MIX);
    const result = await executeSpreadsheet({}, { title: "T", sheets, solve: [MIX] });
    assert.match(result.message, /\nSolves asked for:\n- Solve: maximise Plan!B4 by changing Plan!B2:D2: optimal/);
    assert.deepEqual(result.data?.sheets, PRODUCT_MIX);
    assert.doesNotMatch((await executeSpreadsheet({}, { title: "T", sheets: structuredClone(PRODUCT_MIX) })).message, /Solve/);
  });
});
