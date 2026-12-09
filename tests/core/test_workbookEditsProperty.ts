// Applying edits to a workbook and recalculating gives the workbook built from scratch with the edited
// cells: an independent model (editModel.ts) keeps cells by sheet identity and writes each formula's
// sheet names only at the end, so a rename's rewrite, a merge of value and format, an append's row and
// the refusal of a conflicting or impossible call are each checked against a second derivation. The
// run prints its seed; rerun one with WORKBOOK_EDITS_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { applyWorkbookEdits } from "../../src/core/workbookEdits.js";
import { readEdits } from "../../src/core/editRequests.js";
import { calculatedWorkbook } from "../../src/core/workbookCells.js";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.js";
import { isSpreadsheetErrorValue } from "../../src/engine/spreadsheet-errors.js";
import { seededRandom } from "../engine/seededRandom.js";
import { builtWorkbook } from "./editModel.js";
import { randomEdits, startingModel } from "./editGenerator.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";

const CASES = 400;
const SEED = Number(process.env["WORKBOOK_EDITS_SEED"] ?? Date.now() % 1_000_000);

/** Each sheet's written cells by place, blank ones left out: the stored workbook without its padding. */
const writtenCells = (sheets: SpreadsheetSheet[]): [string, Record<string, unknown>][] =>
  sheets.map((sheet) => [
    sheet.name,
    Object.fromEntries(sheet.data.flatMap((row, r) => row.flatMap((cell, c) => (cell === null ? [] : [[`${r}:${c}`, cell]])))),
  ]);

const shownValue = (value: unknown): unknown => (isSpreadsheetErrorValue(value) ? value.code : value === undefined || value === null ? "" : value);

/** Every calculated value of every sheet, by place, blanks left out. */
function calculatedCells(sheets: SpreadsheetSheet[]): Record<string, unknown>[] {
  const workbook = calculatedWorkbook(sheets, NO_CUSTOM_FUNCTIONS);
  return workbook.calculated.map((grid) =>
    Object.fromEntries(grid.flatMap((row, r) => row.flatMap((value, c) => (shownValue(value) === "" ? [] : [[`${r}:${c}`, shownValue(value)]])))),
  );
}

describe(`applyWorkbookEdits against a workbook built from scratch (seed ${SEED})`, () => {
  it(`agrees on ${CASES} generated workbooks and edit lists, refusing exactly the calls the model refuses`, () => {
    console.log(`WORKBOOK_EDITS_SEED=${SEED}`);
    const random = seededRandom(SEED);
    const tally = { applied: 0, refused: 0 };
    Array.from({ length: CASES }, (_, index) => index).forEach((index) => {
      const model = startingModel(random);
      const start = builtWorkbook(model);
      const raw = randomEdits(random, model);
      const read = readEdits(raw);
      assert.deepEqual(read.problems, [], `case ${index}: generated edits are readable`);
      const outcome = applyWorkbookEdits(start, read.requests);
      const context = `case ${index} (seed ${SEED}): ${JSON.stringify(raw)} on ${JSON.stringify(start)}`;
      assert.equal(outcome.ok, !model.refused, `${context}\n${outcome.ok ? "applied" : outcome.problems.join(" | ")}`);
      if (!outcome.ok) {
        tally.refused += 1;
        return;
      }
      tally.applied += 1;
      const expected = builtWorkbook(model);
      assert.deepEqual(writtenCells(outcome.sheets), writtenCells(expected), context);
      assert.deepEqual(calculatedCells(outcome.sheets), calculatedCells(expected), context);
    });
    console.log(`applied ${tally.applied}, refused ${tally.refused}`);
    assert.ok(tally.applied > CASES / 4 && tally.refused > CASES / 20, `both directions are exercised: ${JSON.stringify(tally)}`);
  });
});
