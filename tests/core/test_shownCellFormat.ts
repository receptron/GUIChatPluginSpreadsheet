// The format a formula or spilled cell shows in (shownCellFormat.ts), in both directions, and a generated property: a
// pasteValues over a whole sheet of formatted formulas and spills leaves calculatedRange reading what it did, so a
// cell's number reads the same whether a formula shows it or a pasted value does. The run prints its seed; rerun one
// with SHOWN_FORMAT_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { isFormulaOrSpilled, shownFormatAt, type ShownSheet } from "../../src/core/shownCellFormat.ts";
import { applyWorkbookEdits } from "../../src/core/workbookEdits.ts";
import { readEdits } from "../../src/core/editRequests.ts";
import { calculatedRange } from "../../src/core/rangeValues.ts";
import type { SpreadsheetCellValue, SpreadsheetSheet, StorableCell } from "../../src/core/types.ts";
import { forTrials, pick, type Random } from "../engine/seededRandom.ts";

const spill = (top: number, left: number, bottom: number, right: number) => ({ anchor: { row: top, col: left }, area: { top, left, bottom, right } });

const sheetOf = (overrides: Partial<ShownSheet>): ShownSheet => ({ stored: [], values: [], shown: [], spills: [], preferDDMMYYYY: false, ...overrides });

describe("isFormulaOrSpilled", () => {
  const sheet = sheetOf({ stored: [[{ v: "=SEQUENCE(2)" }, { v: 3 }, "=A1", "plain"]], spills: [spill(0, 0, 1, 0)] });

  it("holds for a formula, stored bare or as a cell, and for a cell a spill covers", () => {
    assert.equal(isFormulaOrSpilled(sheet, 0, 0), true);
    assert.equal(isFormulaOrSpilled(sheet, 1, 0), true);
    assert.equal(isFormulaOrSpilled(sheet, 0, 2), true);
  });

  it("fails for a value, text, a blank and a cell past the sheet", () => {
    assert.equal(isFormulaOrSpilled(sheet, 0, 1), false);
    assert.equal(isFormulaOrSpilled(sheet, 0, 3), false);
    assert.equal(isFormulaOrSpilled(sheet, 1, 1), false);
    assert.equal(isFormulaOrSpilled(sheet, 99, 99), false);
    assert.equal(isFormulaOrSpilled(sheetOf({}), 0, 0), false);
  });
});

describe("shownFormatAt", () => {
  it("gives a spilled number its anchor's format, and a cell's own format first", () => {
    const sheet = sheetOf({
      stored: [[{ v: "=SEQUENCE(1,3)", f: "0.00" }, null, { v: null, f: "0%" }]],
      values: [[1, 2, 3]],
      shown: [["1.00", "2.00", "300%"]],
      spills: [spill(0, 0, 0, 2)],
    });
    assert.deepEqual(
      [0, 1, 2].map((col) => shownFormatAt(sheet, 0, col)),
      ["0.00", "0.00", "0%"],
    );
  });

  it("gives a number the format its formula, or its anchor's, implies", () => {
    const sheet = sheetOf({ stored: [[{ v: "=TO_PERCENT(SEQUENCE(1,2))" }]], values: [[1, 2]], shown: [["100.00%", "200.00%"]], spills: [spill(0, 0, 0, 1)] });
    assert.deepEqual([shownFormatAt(sheet, 0, 0), shownFormatAt(sheet, 0, 1)], ["0.00%", "0.00%"]);
  });

  it("gives text or a logical its own format, or none, and a blank or a cell past the sheet none", () => {
    const sheet = sheetOf({ stored: [[{ v: '="x"', f: "@" }, { v: "=TRUE()" }, null]], values: [["x", true, null]], shown: [["x", true, null]] });
    assert.deepEqual(
      [0, 1, 2].map((col) => shownFormatAt(sheet, 0, col)),
      ["@", undefined, undefined],
    );
    assert.equal(shownFormatAt(sheet, 9, 9), undefined);
  });
});

const SEED = Number(process.env["SHOWN_FORMAT_SEED"] ?? Date.now() % 1_000_000);
const TRIALS = 40;
const SIZE = 4;
const READ_RANGE = "S!A1:F6";

const FORMULAS = [
  "=SEQUENCE(2,2)",
  "=SEQUENCE(3)/4",
  "=TO_DOLLARS(5)",
  "=TO_PERCENT(SEQUENCE(2))",
  "=TO_DOLLARS(SEQUENCE(1,2))",
  "=DATE(2024,1,SEQUENCE(2))",
  "=1/0",
  '="x"',
  "=TRUE()",
  '=TEXT(1200,"#,##0")',
  "=SEQUENCE(1,2,0.5)",
];
const VALUES: { v: SpreadsheetCellValue }[] = [{ v: 1200 }, { v: "1,200" }, { v: "kept" }, { v: true }];
const FORMATS = ["0.00", "0%", "yyyy-mm-dd", "@", "$#,##0", "h:mm"];

function cellOf(random: Random): StorableCell {
  const base = random() < 0.5 ? { v: pick(random, FORMULAS) } : pick(random, VALUES);
  return random() < 0.6 ? base : { ...base, f: pick(random, FORMATS) };
}

const generatedSheet = (random: Random): SpreadsheetSheet[] => [
  { name: "S", data: Array.from({ length: SIZE }, () => Array.from({ length: SIZE }, () => (random() < 0.4 ? null : cellOf(random)))) },
];

describe(`pasteValues over a whole sheet leaves calculatedRange as it was (seed ${SEED})`, () => {
  it("reads every cell the same, a formula's number and its pasted value alike", () => {
    const accepted = { count: 0 };
    forTrials(SEED, TRIALS, (random) => {
      const sheets = generatedSheet(random);
      const outcome = applyWorkbookEdits(sheets, readEdits([{ op: "pasteValues", range: READ_RANGE }]).requests);
      if (!outcome.ok) return;
      accepted.count += 1;
      assert.deepEqual(calculatedRange(outcome.sheets, READ_RANGE), calculatedRange(sheets, READ_RANGE), `seed ${SEED}: ${JSON.stringify(sheets)}`);
    });
    assert.ok(accepted.count > TRIALS / 2, `seed ${SEED}: only ${accepted.count} pastes accepted`);
  });
});
