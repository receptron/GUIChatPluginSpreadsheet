// The results an edit moved, before and after: against the workbook calculated before the edits and
// after them, each cell found before the edits by plain arithmetic, over generated models and edits;
// and the reply's line for spills, added sheets, inserted rows and the cap. The generated run prints
// its seed; rerun one with MOVED_RESULTS_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { movedLine, movedResults } from "../../src/core/movedResults.js";
import { DEPENDENTS_LISTED } from "../../src/core/dependentCells.js";
import { applyWorkbookEdits, type WorkbookEditResult } from "../../src/core/workbookEdits.js";
import { readEdits } from "../../src/core/editRequests.js";
import { isUnchanged, sameValue } from "../../src/core/valueChange.js";
import { calculatedAt, calculatedWorkbook, sheetIndex, type Workbook } from "../../src/core/workbookCells.js";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.js";
import type { SpreadsheetSheet, StorableCell } from "../../src/core/types.js";
import { pick, seededRandom, type Random } from "../engine/seededRandom.js";

const calculated = (sheets: SpreadsheetSheet[]): Workbook => calculatedWorkbook(sheets, NO_CUSTOM_FUNCTIONS);

/** The edits applied, or the test fails with their problems. */
function edited(sheets: SpreadsheetSheet[], raw: unknown[]): WorkbookEditResult {
  const read = readEdits(raw);
  assert.deepEqual(read.problems, []);
  const outcome = applyWorkbookEdits(sheets, read.requests);
  if (!outcome.ok) assert.fail(outcome.problems.join(" | "));
  return outcome;
}

/** The places the reply starts its walk from: the cells written and cleared. */
const startsOf = (workbook: Workbook, result: WorkbookEditResult) =>
  [...result.written, ...result.cleared].map((cell) => ({ sheet: sheetIndex(workbook, cell.sheet), row: cell.row, col: cell.col }));

function lineOf(sheets: SpreadsheetSheet[], raw: unknown[]): string {
  const result = edited(sheets, raw);
  const after = calculated(result.sheets);
  return movedLine(after, () => calculated(result.before), result.origins, startsOf(after, result));
}

const cells = (rows: (number | string | null)[][]): StorableCell[][] => rows.map((row) => row.map((value) => (value === null ? null : { v: value })));

describe("movedLine", () => {
  it("gives each dependent's value before and after, the largest relative change first", () => {
    const sheets: SpreadsheetSheet[] = [
      { name: "Inputs", data: cells([[100], [10]]) },
      { name: "Model", data: cells([["=Inputs!A1*Inputs!A2"], ["=A1*0.2"], ["=Inputs!A2+1"], ["=Inputs!A1+1000"]]) },
    ];
    const line = lineOf(sheets, [{ op: "set", cell: "Inputs!A1", v: 120 }]);
    assert.equal(
      line,
      "\n- Formula cells that read the cells changed (3 in all; 3 changed, 0 unchanged), before -> after the edit: " +
        "Model!A1: 1000 -> 1200 (+200, +20%), from =Inputs!A1*Inputs!A2; Model!A2: 200 -> 240 (+40, +20%), from =A1*0.2, through Model!A1; " +
        "Model!A4: 1100 -> 1120 (+20, +1.82%), from =Inputs!A1+1000.",
    );
  });

  it("names the results that became errors first, and counts and marks the unchanged", () => {
    const sheets: SpreadsheetSheet[] = [{ name: "S", data: cells([[5, "=A1*2", "=IF(ISNUMBER(A1),1,1)", "=A1+1"]]) }];
    const line = lineOf(sheets, [{ op: "set", cell: "S!A1", v: "x" }]);
    assert.match(line, /\(3 in all; 2 changed, 1 unchanged\)/);
    assert.match(line, /S!B1: 10 -> #VALUE! \(became an error\), from =A1\*2; S!D1: 6 -> #VALUE! \(became an error\), from =A1\+1; S!C1 = 1, unchanged/);
  });

  it("gives a spill's size before and after", () => {
    const sheets: SpreadsheetSheet[] = [{ name: "S", data: cells([[2, "=SEQUENCE(A1)"]]) }];
    assert.match(lineOf(sheets, [{ op: "set", cell: "S!A1", v: 4 }]), /S!B1: 1 -> 1, spilling 2x1 -> 4x1, from =SEQUENCE\(A1\)/);
    assert.match(lineOf(sheets, [{ op: "set", cell: "S!A1", v: 1 }]), /S!B1: 1 -> 1, spilling 2x1 -> 1x1/);
  });

  it("finds a dependent where it was before rows were inserted above it, and a renamed sheet's cells", () => {
    const sheets: SpreadsheetSheet[] = [
      { name: "In", data: cells([[3]]) },
      { name: "M", data: cells([[null], ["=In!A1*2"]]) },
    ];
    const edits = [
      { op: "insertRows", range: "M!1:2" },
      { op: "renameSheet", sheet: "M", name: "Model" },
      { op: "set", cell: "In!A1", v: 4 },
    ];
    assert.match(lineOf(sheets, edits), /Model!A4: 6 -> 8 \(\+2, \+33\.3%\), from =In!A1\*2\./);
  });

  it("finds a dependent where it was before columns before it were deleted", () => {
    const sheets: SpreadsheetSheet[] = [{ name: "S", data: cells([[1, null, null, "=A1+10"]]) }];
    assert.match(
      lineOf(sheets, [
        { op: "deleteColumns", range: "S!B:C" },
        { op: "set", cell: "S!A1", v: 2 },
      ]),
      /S!B1: 11 -> 12 /,
    );
  });

  it("says a dependent on a sheet with no origin had no formula before", () => {
    const after = calculated([
      { name: "S", data: cells([[1]]) },
      { name: "New", data: cells([["=S!A1+1"]]) },
    ]);
    const origins = [
      { before: 0, axisChanges: [] },
      { before: null, axisChanges: [] },
    ];
    const line = movedLine(after, () => calculated([{ name: "S", data: cells([[0]]) }]), origins, [{ sheet: 0, row: 0, col: 0 }]);
    assert.match(line, /\(1 in all; 1 changed, 0 unchanged\), before -> after the edit: New!A1 = 2, no formula there before the edit, from =S!A1\+1\./);
  });

  it("says a dependent whose place held a value before had no formula there", () => {
    const after = calculated([{ name: "S", data: cells([[1, "=A1*3"]]) }]);
    const line = movedLine(after, () => calculated([{ name: "S", data: cells([[1, 9]]) }]), [{ before: 0, axisChanges: [] }], [{ sheet: 0, row: 0, col: 0 }]);
    assert.match(line, /S!B1 = 3, no formula there before the edit/);
  });

  it("lists at most DEPENDENTS_LISTED and counts the rest", () => {
    const readers = Array.from({ length: DEPENDENTS_LISTED + 4 }, (_, k) => [`=A1*${k + 1}`]);
    const sheets: SpreadsheetSheet[] = [{ name: "S", data: cells([[1], ...readers.map((row) => [null, ...row])]) }];
    const line = lineOf(sheets, [{ op: "set", cell: "S!A1", v: 2 }]);
    assert.match(line, new RegExp(`\\(${DEPENDENTS_LISTED + 4} in all; ${DEPENDENTS_LISTED + 4} changed, 0 unchanged\\)`));
    assert.match(line, /; and 4 more\.$/);
    assert.equal(line.match(/ -> /g)?.length, DEPENDENTS_LISTED + 1, "one arrow per listed cell, and one in the header");
  });

  it("says nothing for no cells changed, and when no formula reads them", () => {
    const sheets: SpreadsheetSheet[] = [{ name: "S", data: cells([[1]]) }];
    const workbook = calculated(sheets);
    assert.equal(
      movedLine(workbook, () => assert.fail("the workbook before is not calculated"), [], []),
      "",
    );
    assert.equal(
      movedLine(workbook, () => assert.fail("the workbook before is not calculated"), [], [{ sheet: 0, row: 0, col: 0 }]),
      "\n- No other formula cell reads the cells changed.",
    );
  });
});

const SEED = Number(process.env["MOVED_RESULTS_SEED"] ?? Date.now() % 1_000_000);
const CASES = 150;
const INPUTS = 6;
const FORMULAS = 8;
const MOST_EDITS = 3;
const MOST_INSERTED = 2;
const BIG = 50;

const index = (random: Random, size: number): number => Math.floor(random() * size);

/** A formula of the model's row `row`: linear in the inputs and the rows above, or one that can turn into an error or text. */
function randomFormula(random: Random, row: number): string {
  const input = (): string => `In!A${index(random, INPUTS) + 1}`;
  const above = (): string => (row > 0 ? `A${index(random, row) + 1}` : input());
  const roll = random();
  if (roll < 0.15) return `=1/(${input()}-${index(random, BIG)})`;
  if (roll < 0.25) return `=IF(${input()}>${index(random, BIG)},"high","low")`;
  if (roll < 0.35) return `=${input()}*0+7`;
  return `=${index(random, 5) + 1}*${input()}+${above()}-${index(random, BIG)}`;
}

const randomModel = (random: Random): SpreadsheetSheet[] => [
  { name: "In", data: Array.from({ length: INPUTS }, () => [{ v: index(random, BIG) }]) },
  { name: "Model", data: Array.from({ length: FORMULAS }, (_, row) => [{ v: randomFormula(random, row) }]) },
];

function randomEdit(random: Random): Record<string, unknown> {
  const cell = `In!A${index(random, INPUTS) + 1}`;
  const roll = random();
  if (roll < 0.15) return { op: "set", cell, v: "x" };
  if (roll < 0.25) return { op: "clear", range: cell };
  return { op: "set", cell, v: index(random, BIG) };
}

/** Distinct input cells per call, so no two edits meet; sometimes rows inserted into the model first. */
function randomEdits(random: Random): { raw: Record<string, unknown>[]; inserted: { at: number; count: number } | null } {
  const edits = Array.from({ length: index(random, MOST_EDITS) + 1 }, () => randomEdit(random));
  const seen = new Set<string>();
  const distinct = edits.filter((edit) => {
    const cell = String(edit["cell"] ?? edit["range"]);
    if (seen.has(cell)) return false;
    seen.add(cell);
    return true;
  });
  if (random() < 0.5) return { raw: distinct, inserted: null };
  const inserted = { at: index(random, FORMULAS) + 1, count: index(random, MOST_INSERTED) + 1 };
  return { raw: [{ op: "insertRows", range: `Model!${inserted.at}:${inserted.at + inserted.count - 1}` }, ...distinct], inserted };
}

/** A model row after the insert, back where it was before it, by plain arithmetic. */
const rowBefore = (row: number, inserted: { at: number; count: number } | null): number =>
  inserted === null || row < inserted.at - 1 ? row : row - inserted.count;

describe(`movedResults against the workbook calculated before and after (seed ${SEED})`, () => {
  it(`pairs each dependent with its two calculated values, and calls it unchanged exactly when they agree, over ${CASES} generated models`, () => {
    console.log(`MOVED_RESULTS_SEED=${SEED}`);
    const random = seededRandom(SEED);
    const counts = { changed: 0, unchanged: 0, errors: 0 };
    Array.from({ length: CASES }, (_, k) => k).forEach((caseIndex) => {
      const start = randomModel(random);
      const { raw, inserted } = randomEdits(random);
      const context = `case ${caseIndex} (seed ${SEED}): ${JSON.stringify(raw)} on ${JSON.stringify(start)}`;
      const result = edited(start, raw);
      const [after, before] = [calculated(result.sheets), calculated(start)];
      const { results } = movedResults(after, () => before, result.origins, startsOf(after, result));
      results.forEach(({ dependent: { cell }, before: was, after: is, change }) => {
        const truthBefore = calculatedAt(before, cell.sheet, rowBefore(cell.row, inserted), cell.col);
        const truthAfter = calculatedAt(after, cell.sheet, cell.row, cell.col);
        assert.ok(was !== null && sameValue(was.value, truthBefore), `${context}: before at ${JSON.stringify(cell)}`);
        assert.ok(sameValue(is.value, truthAfter), `${context}: after at ${JSON.stringify(cell)}`);
        assert.equal(isUnchanged(change), sameValue(truthBefore, truthAfter), `${context}: unchanged at ${JSON.stringify(cell)}`);
        counts[isUnchanged(change) ? "unchanged" : "changed"] += 1;
        if (change.value.kind === "intoError" || change.value.kind === "outOfError") counts.errors += 1;
      });
      const ranks = results.map(({ change }) => (isUnchanged(change) ? 1 : 0));
      assert.deepEqual(ranks, ranks.toSorted(), `${context}: every changed result is listed before the unchanged`);
    });
    console.log(`results changed ${counts.changed}, unchanged ${counts.unchanged}, turned into or out of an error ${counts.errors}`);
    assert.ok(counts.changed > 0 && counts.unchanged > 0 && counts.errors > 0, "every direction is exercised");
  });
});
