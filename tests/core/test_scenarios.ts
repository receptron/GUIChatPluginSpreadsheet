// Named scenarios on a sheet and their summary, as Excel's Scenario Manager keeps and reports them.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { SCENARIO_LIMITS, readScenarios } from "../../src/core/scenarios.js";
import { SCENARIO_SUMMARY_LIMITS, SCENARIO_SUMMARY_REQUESTS, scenarioSummaries, scenarioSummariesNote } from "../../src/core/scenarioSummary.js";
import { scenarioProblems, scenarioProblemsNote } from "../../src/core/scenarioProblems.js";
import { shiftedScenarios } from "../../src/core/scenarioShift.js";
import { askedScenarioSummaries } from "../../src/core/askedRequests.js";
import { withAxisChange } from "../../src/core/axisEdit.js";
import { executeSpreadsheet } from "../../src/core/plugin.js";
import { calculatedWorkbook, locateCell } from "../../src/core/workbookCells.js";
import { valueText } from "../../src/core/explainText.js";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";
import { sheet, type Written } from "./writtenSheet.js";
import { pick, seededRandom } from "../engine/seededRandom.js";
import { indexToColumn } from "../../src/engine/parser.js";

const LOAN = 200_000;
const PAYMENT_CENTS = 100;
const loanSheet = (scenarios: unknown): SpreadsheetSheet => ({
  ...sheet("Model", [
    ["Loan", LOAN],
    ["Rate", 0.05],
    ["Months", 360],
    ["Payment", "=PMT(B2/12,B3,-B1)"],
    ["Total", "=B4*B3"],
  ]),
  scenarios,
});
const SCENARIOS = [
  { name: "Low rate", values: { B2: 0.04 }, comment: "fixed" },
  { name: "Short", values: { $B$2: 0.06, b3: 180 } },
];

/** Scenarios given by name, as the request reader turns them into a sheet's list. */
const askedScenarios = (byName: Record<string, unknown>): unknown =>
  askedScenarioSummaries([{ sheet: "S", cells: [], scenarios: byName }]).requests[0]?.scenarios;

const summaryOf = (sheets: SpreadsheetSheet[], cells: string[], name = "Model"): string => scenarioSummaries(sheets, [{ sheet: name, cells }])[0] ?? "";

/** Each `Model!B4 = n` the text gives, in order, rounded to cents. */
const payments = (text: string): number[] =>
  [...text.matchAll(/Model!B4 = (-?[\d.]+)/g)].map(([, n = ""]) => Math.round(Number(n) * PAYMENT_CENTS) / PAYMENT_CENTS);

describe("readScenarios", () => {
  it("reads names, values and comments, the cells upper-cased and `$` dropped", () => {
    const { scenarios, problems } = readScenarios(SCENARIOS);
    assert.deepEqual(problems, []);
    assert.deepEqual(
      scenarios.map((scenario) => [scenario.name, scenario.comment, scenario.values.map((value) => [value.address, value.value])]),
      [
        ["Low rate", "fixed", [["B2", 0.04]]],
        [
          "Short",
          "",
          [
            ["B2", 0.06],
            ["B3", 180],
          ],
        ],
      ],
    );
  });

  it("reads nothing from nothing, and names a list that is not one", () => {
    assert.deepEqual(readScenarios(undefined), { scenarios: [], problems: [] });
    assert.deepEqual(readScenarios(null), { scenarios: [], problems: [] });
    assert.deepEqual(readScenarios({ name: "x" }).problems, ['"scenarios" must be a list']);
  });

  it("leaves out each entry it cannot read, naming why, and keeps the rest", () => {
    const entries: unknown[] = [
      "x",
      { values: { B2: 1 } },
      { name: "  ", values: { B2: 1 } },
      { name: "N".repeat(SCENARIO_LIMITS.nameLength + 1), values: { B2: 1 } },
      { name: "ok", values: { B2: 1 } },
      { name: "OK", values: { B2: 2 } },
      { name: "a", values: [1] },
      { name: "b", values: {} },
      { name: "c", values: { "B2:B3": 1 } },
      { name: "d", values: { "Other!B2": 1 } },
      { name: "e", values: { ZZZZ1: 1 } },
      { name: "f", values: { B2: "=1+1" } },
      { name: "g", values: { B2: Number.NaN } },
      { name: "h", values: { B2: null } },
      { name: "i", values: { B2: 1, $B$2: 2 } },
      { name: "j", values: { B2: 1 }, comment: 5 },
      { name: "k", values: Object.fromEntries(Array.from({ length: SCENARIO_LIMITS.changingCells + 1 }, (_, row) => [`A${row + 1}`, row])) },
    ];
    const { scenarios, problems } = readScenarios(entries);
    assert.deepEqual(
      scenarios.map((scenario) => scenario.name),
      ["ok"],
    );
    assert.deepEqual(problems, [
      "scenario 1: it is not an object",
      'scenario 2: "name" must be text, such as "Best case"',
      'scenario 3: "name" must be text, such as "Best case"',
      `scenario 4: "name" is longer than ${SCENARIO_LIMITS.nameLength} characters`,
      'scenario 6: an earlier scenario is named "OK"',
      'scenario 7: "a": "values" must be an object of cells and their values, such as {"B3": 0.04}',
      `scenario 8: "b": a scenario changes 1 to ${SCENARIO_LIMITS.changingCells} cells`,
      'scenario 9: "c": "B2:B3" is not one cell on this sheet, such as "B3"',
      'scenario 10: "d": "Other!B2" is not one cell on this sheet, such as "B3"',
      'scenario 11: "e": "ZZZZ1" is not one cell on this sheet, such as "B3"',
      'scenario 12: "f": B2\'s value is a formula; a scenario holds values',
      'scenario 13: "g": B2\'s value is not a finite number',
      'scenario 14: "h": B2\'s value must be a number, text or true/false',
      'scenario 15: "i": B2 is given twice',
      'scenario 16: "j": "comment" must be text',
      `scenario 17: "k": a scenario changes 1 to ${SCENARIO_LIMITS.changingCells} cells`,
    ]);
  });

  it("keeps at most the bound of scenarios on one sheet", () => {
    const many = Array.from({ length: SCENARIO_LIMITS.scenarios + 1 }, (_, index) => ({ name: `s${index}`, values: { A1: index } }));
    const { scenarios, problems } = readScenarios(many);
    assert.equal(scenarios.length, SCENARIO_LIMITS.scenarios);
    assert.deepEqual(problems, [`scenario ${SCENARIO_LIMITS.scenarios + 1}: a sheet keeps at most ${SCENARIO_LIMITS.scenarios} scenarios`]);
  });
});

describe("scenarioSummaries", () => {
  it("gives the result cells as they stand and under each scenario, as the payment worked by hand", () => {
    const text = summaryOf([loanSheet(SCENARIOS)], ["Model!B4", "B5"]);
    assert.match(text, /^Scenario summary of Model \(the workbook is unchanged\):\n {2}- Current values, B2 = 0\.05, B3 = 360: Model!B4 = /);
    assert.match(text, /\n {2}- "Low rate" \(fixed\), B2 = 0\.04: Model!B4 = /);
    assert.match(text, /\n {2}- "Short", B2 = 0\.06, B3 = 180: Model!B4 = /);
    assert.deepEqual(payments(text), [1073.64, 954.83, 1687.71]);
  });

  it("writes text and logical values, and reads result cells on another sheet", () => {
    const model = {
      ...sheet("Model", [
        ["Mode", "a"],
        ["Flag", true],
      ]),
      scenarios: [{ name: "b", values: { B1: "b", B2: false } }],
    };
    const report = sheet("Report", [['=Model!B1&IF(Model!B2,"+","-")']]);
    const text = summaryOf([model, report], ["Report!A1"]);
    assert.match(text, /Current values, B1 = "a", B2 = TRUE: Report!A1 = "a\+"/);
    assert.match(text, /"b", B1 = "b", B2 = FALSE: Report!A1 = "b-"/);
  });

  it("never changes the workbook it summarises", () => {
    const sheets = [loanSheet(SCENARIOS)];
    const before = JSON.stringify(sheets);
    summaryOf(sheets, ["B4"]);
    assert.equal(JSON.stringify(sheets), before);
  });

  it("says why it cannot run", () => {
    const sheets = [loanSheet(SCENARIOS), sheet("Plain", [[1]])];
    assert.equal(summaryOf(sheets, ["B4"], "Nope"), 'Scenario summary not run: the workbook has no sheet named "Nope".');
    assert.equal(summaryOf(sheets, ["B4"], "Plain"), "Scenario summary not run: Plain has no scenarios.");
    assert.equal(summaryOf(sheets, []), `Scenario summary not run: it names 0 result cells; a summary shows 1 to ${SCENARIO_SUMMARY_LIMITS.results}.`);
    assert.match(summaryOf(sheets, ["Nope!B4"]), /^Scenario summary not run: Nope!B4: the workbook has no sheet named "Nope"\.$/);
  });

  it("stops at its time limit and counts the scenarios left", () => {
    const clock = { now: 0 };
    const tick = (): number => {
      clock.now += SCENARIO_SUMMARY_LIMITS.timeMs / 2;
      return clock.now;
    };
    const [text = ""] = scenarioSummaries([loanSheet(SCENARIOS)], [{ sheet: "Model", cells: ["B4"] }], NO_CUSTOM_FUNCTIONS, tick);
    assert.match(text, /"Low rate"/);
    assert.match(text, /1 more scenario\(s\) not calculated: the time limit of \d+ ms was reached\.$/);
  });

  it("runs at most the bound a reply, counting the rest, and says nothing when none were asked for", () => {
    const requests = Array.from({ length: SCENARIO_SUMMARY_REQUESTS + 2 }, () => ({ sheet: "Model", cells: ["B4"] }));
    const lines = scenarioSummaries([loanSheet(SCENARIOS)], requests);
    assert.equal(lines.length, SCENARIO_SUMMARY_REQUESTS + 1);
    assert.equal(lines.at(-1), `2 more scenario summary(ies) not run: at most ${SCENARIO_SUMMARY_REQUESTS} a reply.`);
    assert.equal(scenarioSummariesNote([]), "");
    assert.match(scenarioSummariesNote(["x"]), /^\nScenario summaries asked for:\n- x$/);
  });
});

describe("Microsoft's Scenario Manager example", () => {
  // support.microsoft.com, "Switch between various sets of values by using scenarios": Gross Profit in B4 is =B2-B3.
  const budget = sheet("Budget", [
    ["", "Amount"],
    ["Gross Revenue", 50_000],
    ["Costs of Goods Sold", 13_200],
    ["Gross Profit", "=B2-B3"],
  ]);
  const EXAMPLE = { "Worst Case": { B2: 50_000, B3: 13_200 }, "Best Case": { B2: 150_000, B3: 26_000 } };

  it("gives the article's gross profit for each case, given with the request", () => {
    const [text = ""] = scenarioSummaries([budget], [{ sheet: "Budget", cells: ["B4"], scenarios: askedScenarios(EXAMPLE) }]);
    assert.equal(
      text,
      [
        "Scenario summary of Budget (the workbook is unchanged):",
        "  - Current values, B2 = 50000, B3 = 13200: Budget!B4 = 36800",
        '  - "Worst Case", B2 = 50000, B3 = 13200: Budget!B4 = 36800',
        '  - "Best Case", B2 = 150000, B3 = 26000: Budget!B4 = 124000',
      ].join("\n"),
    );
  });

  it("gives the same summary for the cases kept on the sheet", () => {
    const kept = { ...budget, scenarios: Object.entries(EXAMPLE).map(([name, values]) => ({ name, values })) };
    const [stored = ""] = scenarioSummaries([kept], [{ sheet: "Budget", cells: ["B4"] }]);
    const [given = ""] = scenarioSummaries([budget], [{ sheet: "Budget", cells: ["B4"], scenarios: askedScenarios(EXAMPLE) }]);
    assert.equal(stored, given);
  });
});

describe("scenarios given with the request", () => {
  it("are summarised in place of the sheet's own, which stay as they are", () => {
    const sheets = [loanSheet(SCENARIOS)];
    const [text = ""] = scenarioSummaries(sheets, [{ sheet: "Model", cells: ["B4"], scenarios: askedScenarios({ High: { B2: 0.08 } }) }]);
    assert.doesNotMatch(text, /Low rate/);
    assert.match(text, /"High", B2 = 0\.08: Model!B4 = /);
    assert.deepEqual(sheets[0]?.scenarios, SCENARIOS);
  });

  it("are refused whole when one cannot be read, and run on a sheet with none of its own", () => {
    const plain = sheet("Plain", [[1, "=A1*2"]]);
    const run = (given: unknown): string => scenarioSummaries([plain], [{ sheet: "Plain", cells: ["B1"], scenarios: given }])[0] ?? "";
    assert.match(run(askedScenarios({ Two: { A1: 2 } })), /"Two", A1 = 2: Plain!B1 = 4$/);
    assert.equal(
      run(askedScenarios({ Two: { A1: 2 }, Bad: { "A1:A2": 1 } })),
      'Scenario summary not run: the scenarios given cannot be read (scenario 2: "Bad": "A1:A2" is not one cell on this sheet, such as "B3").',
    );
    assert.match(run(askedScenarios({})), /^Scenario summary not run: Plain has no scenarios\.$/);
  });
});

describe("askedScenarioSummaries", () => {
  it("reads each entry it can, and names each it cannot", () => {
    const given = { Best: { B2: 0.04 } };
    const asked = askedScenarioSummaries([
      { sheet: "Model", cells: ["B4"] },
      5,
      { sheet: 1, cells: "B4" },
      { sheet: "Model", cells: ["B4"], scenarios: given },
      { sheet: "Model", cells: ["B4"], scenarios: [given] },
    ]);
    assert.deepEqual(asked.requests, [
      { sheet: "Model", cells: ["B4"] },
      { sheet: "Model", cells: ["B4"], scenarios: [{ name: "Best", values: { B2: 0.04 } }] },
    ]);
    assert.deepEqual(asked.problems, [
      'scenarioSummary entry 2 is the number 5, not an object such as { "sheet": "Model", "cells": ["Model!B5"], "scenarios": { "Best case": { "B2": 0.04 } } }.',
      'scenarioSummary entry 3: "sheet" is the number 1, not a sheet name; "cells" is the text "B4", not a list of cell names.',
      'scenarioSummary entry 5: "scenarios" is a list, not an object of names and their values.',
    ]);
    assert.deepEqual(askedScenarioSummaries(undefined), { requests: [], problems: [] });
    assert.match(askedScenarioSummaries("x").problems[0] ?? "", /^scenarioSummary must be a list/);
  });
});

describe("scenarios when rows or columns change", () => {
  it("moves each changing cell with its cell, and drops the value of one deleted", () => {
    const home = { sheet: "Model", sheetNames: ["Model"] };
    const moved = shiftedScenarios(SCENARIOS, home, { sheet: "Model", axis: "row", at: 0, count: 1, kind: "insert" });
    assert.deepEqual(moved, [
      { name: "Low rate", values: { B3: 0.04 }, comment: "fixed" },
      { name: "Short", values: { $B$3: 0.06, B4: 180 } },
    ]);
    const deleted = shiftedScenarios(SCENARIOS, home, { sheet: "Model", axis: "row", at: 2, count: 1, kind: "delete" });
    assert.deepEqual(deleted, [
      { name: "Low rate", values: {}, comment: "fixed" },
      { name: "Short", values: { B2: 180 } },
    ]);
    assert.equal(shiftedScenarios("x", home, { sheet: "Model", axis: "row", at: 0, count: 1, kind: "insert" }), "x");
  });

  it("moves through withAxisChange, leaving other sheets' scenarios alone", () => {
    const other = { ...sheet("Other", [[1]]), scenarios: [{ name: "o", values: { A1: 2 } }] };
    const changed = withAxisChange([loanSheet(SCENARIOS), other], { sheet: "model", axis: "column", at: 1, count: 1, kind: "insert" });
    assert.ok(Array.isArray(changed));
    assert.deepEqual(changed[0]?.scenarios, [
      { name: "Low rate", values: { C2: 0.04 }, comment: "fixed" },
      { name: "Short", values: { $C$2: 0.06, C3: 180 } },
    ]);
    assert.deepEqual(changed[1]?.scenarios, other.scenarios);
  });
});

describe("scenarios in the reply", () => {
  it("names the scenarios not read, and answers a summary", async () => {
    assert.equal(scenarioProblemsNote(scenarioProblems([loanSheet(SCENARIOS)])), "");
    const sheets = [loanSheet([...SCENARIOS, { name: "bad" }])];
    const result = await executeSpreadsheet({}, { title: "Loan", sheets, scenarioSummary: [{ sheet: "Model", cells: ["B4"] }] });
    assert.match(result.message ?? "", /1 scenario problem\(s\): Model: scenario 3: "bad": "values" must be an object/);
    assert.match(result.message ?? "", /Scenario summaries asked for:\n- Scenario summary of Model/);
  });
});

const isSheet = (each: SpreadsheetSheet | undefined): each is SpreadsheetSheet => each !== undefined;

/** The value of `output` once each of `values` is written into the stored sheets and they are calculated afresh. */
function freshValue(sheets: SpreadsheetSheet[], values: Record<string, Written>, output: string): string {
  const written = sheets.map((each, index) =>
    index !== 0
      ? each
      : {
          name: each.name,
          data: each.data.map((row, r) =>
            row.map((cell, c) => {
              const address = `${indexToColumn(c)}${r + 1}`;
              return address in values ? { v: values[address] } : cell;
            }),
          ),
        },
  );
  const workbook = calculatedWorkbook(written, NO_CUSTOM_FUNCTIONS);
  const cell = locateCell(workbook, output);
  return typeof cell === "string" ? cell : valueText(workbook.calculated[cell.sheet]?.[cell.row]?.[cell.col]);
}

const SEED = Number(process.env["SCENARIO_SEED"] ?? Date.now() % 1_000_000) || 1;
const INPUT_ROWS = 4;
const MODELS = 25;
const SCENARIOS_PER_MODEL = 3;
const CHANGED_SHARE = 0.6;
const VALUES: readonly Written[] = [0, 1, -2.5, 7, 0.125, "x", "", true, false];
const FORMULAS = ["=A1+A2*A3", "=IF(A4,A1,A2)", "=A1&A2", "=SUM(A1:A4)", "=A3/A2", "=ISTEXT(A1)+A2", "=Model!A1*2"];

describe(`over generated models (seed ${SEED}; rerun with SCENARIO_SEED)`, () => {
  it("each scenario's results equal the outputs calculated after writing its values", () => {
    const random = seededRandom(SEED);
    Array.from({ length: MODELS }, (_, model) => {
      const inputs: Written[][] = Array.from({ length: INPUT_ROWS }, () => [pick(random, VALUES), pick(random, FORMULAS)]);
      const scenarios = Array.from({ length: SCENARIOS_PER_MODEL }, (__, index) => ({
        name: `s${index}`,
        values: Object.fromEntries(
          Array.from({ length: INPUT_ROWS }, (___, row) => [`A${row + 1}`, pick(random, VALUES)]).filter(() => random() < CHANGED_SHARE),
        ),
      })).filter((scenario) => Object.keys(scenario.values).length > 0);
      const sheets = [{ ...sheet("Model", inputs), scenarios }, sheet("Report", [["=Model!B1+Model!B4"]])];
      const outputs = ["Model!B1", "Model!B2", "Model!B3", "Report!A1"];
      const byName = Object.fromEntries(scenarios.map((scenario) => [scenario.name, scenario.values]));
      const given = scenarioSummaries([{ ...sheets[0], scenarios: undefined }, ...sheets.slice(1)].filter(isSheet), [
        { sheet: "Model", cells: outputs, scenarios: askedScenarios(byName) },
      ]);
      [summaryOf(sheets, outputs), given[0] ?? ""].forEach((text) => {
        const lines = text.split("\n");
        scenarios.forEach((scenario) => {
          const expected = outputs.map((output) => `${output} = ${freshValue(sheets, scenario.values, output)}`).join(", ");
          const line = lines.find((each) => each.startsWith(`  - "${scenario.name}", `)) ?? "";
          assert.ok(line.endsWith(`: ${expected}`), `seed ${SEED}, model ${model}, ${scenario.name}:\n${text}\nexpected ${expected}`);
        });
      });
    });
  });
});
