// What presentSpreadsheet tells the agent about the workbook it made, and a workbook that once
// took QuickJS down with it. The stress test behind both: receptron/mulmoterminal#3113.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { calculationErrors, calculationErrorsNote, FORMULA_QUOTE_LIMIT } from "../../src/core/calculationErrors.js";
import { ERROR_SAMPLES } from "../../src/core/listedFew.js";
import { calculatedRange } from "../../src/core/rangeValues.js";
import { executeSpreadsheet } from "../../src/core/plugin.js";
import { loadCustomFunctions } from "../../src/engine/customFunctions.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";

const sheet = (rows: (string | number)[][], name = "S"): SpreadsheetSheet => ({ name, data: rows.map((row) => row.map((v) => ({ v }))) });

describe("calculationErrors", () => {
  it("is empty for a workbook that calculates", () => {
    const result = calculationErrors([sheet([[1, "=A1*2"]])]);
    assert.deepEqual(result, { count: 0, samples: [], originCount: 0, origins: [], loopCount: 0, loops: [] });
    assert.equal(calculationErrorsNote(result), "");
  });

  it("names a formula cell that calculates to an error, with its formula", () => {
    const result = calculationErrors([
      sheet([
        [0, "=1/A1"],
        ["x", "=VLOOKUP(9,A1:A2,1,FALSE)"],
      ]),
    ]);
    assert.equal(result.count, 2);
    assert.deepEqual(result.samples, ["S!B1 = #DIV/0! (=1/A1)", "S!B2 = #N/A (=VLOOKUP(9,A1:A2,1,FALSE))"]);
  });

  it("does not count text that merely spells an error, typed or returned by a formula", () => {
    assert.equal(calculationErrors([sheet([["#N/A", "#DIV/0!", '="#N/A"', '=IF(1>0,"#VALUE!","")']])]).count, 0);
  });

  it("quotes a long formula only in part", () => {
    const long = `=1/(${"0+".repeat(100)}0)`;
    const [sample] = calculationErrors([sheet([[long]])]).samples;
    assert.ok(sample !== undefined && sample.length < long.length);
    assert.match(sample, new RegExp(`\\(=1/\\(0\\+.{${FORMULA_QUOTE_LIMIT - 6}}… \\[${long.length - FORMULA_QUOTE_LIMIT} more characters\\]\\)$`));
  });

  it("names at most a few and counts the rest", () => {
    const rows = Array.from({ length: ERROR_SAMPLES + 3 }, () => ["=1/0"]);
    const result = calculationErrors([sheet(rows)]);
    assert.equal(result.count, ERROR_SAMPLES + 3);
    assert.equal(result.samples.length, ERROR_SAMPLES);
    assert.match(calculationErrorsNote(result), /and 3 more\.$/);
  });

  it("calculates the workbook's own functions", async () => {
    const workbook: SpreadsheetSheet[] = [
      {
        ...sheet([["=OK()", "=BAD()"]]),
        functions: [
          { name: "OK", params: [], body: "return 1;" },
          { name: "BAD", params: [], body: "throw new Error('no');" },
        ],
      },
    ];
    const functions = await loadCustomFunctions(workbook);
    assert.deepEqual(calculationErrors(workbook, functions).samples, ["S!B1 = #VALUE! (=BAD())"]);
    functions.dispose();
  });
});

describe("presentSpreadsheet's reply", () => {
  it("says which cells calculate to an error", async () => {
    const result = await executeSpreadsheet({}, { title: "t", sheets: [sheet([[0, "=1/A1"]])] });
    assert.match(result.message ?? "", /1 formula cell\(s\) calculate to an error.*S!B1 = #DIV\/0! \(=1\/A1\)/);
  });

  it("says nothing more for a workbook without errors", async () => {
    const result = await executeSpreadsheet({}, { title: "t", sheets: [sheet([[1, "=A1+1"]])] });
    assert.equal(result.message, "Created spreadsheet: t");
  });
});

// Generated stress-test data: two sheets that refer to each other, with workbook functions. Reading
// it ran the calculation out of time, and freeing that QuickJS runtime aborted the module every set
// shared, so each later read threw `RuntimeError: Aborted(Assertion failed: list_empty(…))`.
describe("a workbook that ran QuickJS out of time", () => {
  const workbook: SpreadsheetSheet[] = JSON.parse(readFileSync(path.join(import.meta.dirname, "fixtures/rfm-mutual-sheets.json"), "utf8"));

  // One read after another, each loading and disposing its own functions.
  const readInTurn = async ([range, ...rest]: string[]): Promise<void> => {
    if (range === undefined) return;
    const functions = await loadCustomFunctions(workbook);
    const rows = calculatedRange(workbook, range, functions);
    assert.doesNotThrow(() => functions.dispose());
    assert.ok(rows.length > 0, `${range} came back`);
    return readInTurn(rest);
  };

  it("can be read again and again without taking later reads down", async () => {
    await readInTurn(["RFM!A1:J121", "Settings!A1:H11", "Summary!A1:D8"]);
    const fresh = await loadCustomFunctions([{ functions: [{ name: "AFTER", params: [], body: "return 7;" }] }]);
    assert.equal(fresh.definitions.has("AFTER"), true);
    fresh.dispose();
  });
});

describe("a circular reference in the reply (#467)", () => {
  const looping = [
    {
      name: "Loop",
      data: [
        [{ v: "=B1+1" }, { v: "=A1+1" }, { v: "=A1*2" }],
        [{ v: "=A2" }, { v: 3 }],
      ],
    },
  ];

  it("names each loop's cells, after the cells in error", () => {
    const errors = calculationErrors(looping);
    assert.deepEqual([errors.loopCount, errors.loops], [2, ["Loop!A1, Loop!B1", "Loop!A2"]]);
    assert.match(
      calculationErrorsNote(errors),
      / 2 circular reference\(s\), cells that read each other round in a loop, show #REF!; break each loop: Loop!A1, Loop!B1; Loop!A2\.$/,
    );
  });

  it("names each loop once though several sheets meet it", () => {
    const sheets = [
      { name: "A", data: [[{ v: "=B!A1" }]] },
      { name: "B", data: [[{ v: "=A!A1" }]] },
    ];
    assert.deepEqual(calculationErrors(sheets).loops, ["A!A1, B!A1"]);
  });

  it("adds nothing when there is no loop", () => {
    const errors = calculationErrors([{ name: "S", data: [[{ v: "=1/0" }]] }]);
    assert.equal(errors.loopCount, 0);
    assert.equal(
      calculationErrorsNote(errors),
      " 1 formula cell(s) calculate to an error; fix any that are not meant to be errors before telling the user the spreadsheet is ready: S!A1 = #DIV/0! (=1/0).",
    );
  });
});
