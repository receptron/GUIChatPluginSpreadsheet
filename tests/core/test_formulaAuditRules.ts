// The formula audit's rules against Microsoft's documented examples, in both directions, and a
// generated property: in a column of one relative pattern with one cell changed, that cell and only
// it is named.
// Sources: "Fix an inconsistent formula" https://support.microsoft.com/en-us/excel/fix-an-inconsistent-formula
// and "Detect formula errors in Excel" https://support.microsoft.com/en-us/excel/detect-formula-errors-in-excel

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { patternBreaks } from "../../src/core/patternBreaks.ts";
import { omittedCells } from "../../src/core/omittedCells.ts";
import { emptyReferences } from "../../src/core/emptyReferences.ts";
import { copiedFormula, followsPattern } from "../../src/core/formulaPattern.ts";
import { referencedAreas } from "../../src/core/formulaAreas.ts";
import { pick, seededRandom } from "../engine/seededRandom.ts";
import { auditGrid, columnOf, type GridValue } from "./auditGrid.ts";

const named = (found: { cell: { row: number; col: number } }[]): string[] => found.map(({ cell }) => `${String.fromCharCode(65 + cell.col)}${cell.row + 1}`);

describe("formulaPattern", () => {
  it("copies a formula as Excel does and compares it case and spaces aside", () => {
    assert.equal(copiedFormula("=A1*B1", { row: 0, col: 2 }, { row: 3, col: 2 }), "=A4*B4");
    assert.equal(copiedFormula("=$A$1+A1", { row: 0, col: 2 }, { row: 1, col: 3 }), "=$A$1+B2");
    assert.ok(followsPattern("=A1*B1", { row: 0, col: 2 }, "= a2 * b2", { row: 1, col: 2 }));
    assert.ok(!followsPattern("=A1*B1", { row: 0, col: 2 }, "=A2*B1", { row: 1, col: 2 }));
    assert.ok(!followsPattern('=A1&"x"', { row: 0, col: 2 }, '=A2&"X"', { row: 1, col: 2 }));
  });

  it("reads the areas of cells, ranges, other sheets and whole columns, never quoted text or a call", () => {
    assert.deepEqual(
      referencedAreas('=SUM(B2:B5)+Data!C1+LOG10(D3)+"E5"').map(({ sheet, top, left, bottom, right, single }) => [sheet, top, left, bottom, right, single]),
      [
        [null, 1, 1, 4, 1, false],
        ["Data", 0, 2, 0, 2, true],
        [null, 2, 3, 2, 3, true],
      ],
    );
    assert.deepEqual(referencedAreas("=1+2"), []);
    assert.deepEqual(referencedAreas(""), []);
  });
});

describe("patternBreaks: formulas inconsistent with their region", () => {
  it("names C4 in Microsoft's example, with the formula the pattern gives", () => {
    const grid = [
      [1, 2, "=A1*B1"],
      [3, 4, "=A2*B2"],
      [5, 6, "=A3*B3"],
      [7, 8, "=A4*B2"],
    ];
    const breaks = patternBreaks(auditGrid(grid));
    assert.deepEqual(named(breaks), ["C4"]);
    assert.deepEqual([breaks[0]?.kind, breaks[0]?.written, breaks[0]?.expected], ["inconsistent", "=A4*B2", "=A4*B4"]);
  });

  it("names D4 =SUM(A10:C10) among sums one row each, expecting =SUM(A4:C4)", () => {
    const grid = columnOf(["=SUM(A1:C1)", "=SUM(A2:C2)", "=SUM(A3:C3)", "=SUM(A10:C10)", "=SUM(A5:C5)"], 3);
    const breaks = patternBreaks(auditGrid(grid));
    assert.deepEqual(named(breaks), ["D4"]);
    assert.equal(breaks[0]?.expected, "=SUM(A4:C4)");
  });

  it("names a number written where the pattern reads a cell, and one typed inside the pattern", () => {
    const grid = columnOf(["=A1*B1", "=A2*1.1", "=A3*B3", 99, "=A5*B5"]);
    const breaks = patternBreaks(auditGrid(grid));
    assert.deepEqual(named(breaks), ["C2", "C4"]);
    assert.deepEqual(
      breaks.map(({ kind, expected }) => [kind, expected]),
      [
        ["number in formula", "=A2*B2"],
        ["typed number", "=A4*B4"],
      ],
    );
  });

  it("names the cell at the end of a run whatever follows it, but not the first of a new run", () => {
    assert.deepEqual(named(patternBreaks(auditGrid(columnOf(["=A1*B1", "=A2*B2", "=A3*B3", "=A4*B2", "=D9*2"])))), ["C4"]);
    assert.deepEqual(patternBreaks(auditGrid(columnOf(["=A1*B1", "=A2*B2", "=A3*B3", "=A4+B4", "=A5+B5", "=A6+B6"]))), []);
  });

  it("checks rows as well as columns", () => {
    const breaks = patternBreaks(
      auditGrid([
        [1, 2, 3, 4],
        ["=A1*2", "=B1*2", "=C1*3", "=D1*2"],
      ]),
    );
    assert.deepEqual(named(breaks), ["C2"]);
  });

  it("names nothing in a consistent column, a total reading it, an opening balance it builds on, or a typed number at its end", () => {
    const consistent = columnOf(["=A1*B1", "=A2*B2", "=A3*B3", "=SUM(C1:C3)"]);
    assert.deepEqual(patternBreaks(auditGrid(consistent)), []);
    const ledger = columnOf([1000, "=Rates!A1", "=C2-A3", "=C3-A4", "=C4-A5"]);
    assert.deepEqual(patternBreaks(auditGrid(ledger)), []);
    assert.deepEqual(patternBreaks(auditGrid(columnOf(["=A1*B1", "=A2*B2", "=A3*B3", 600]))), []);
  });

  it("reads a reference naming its own sheet as its own: a total of the run, a range stopping short", () => {
    assert.deepEqual(patternBreaks(auditGrid(columnOf(["=A1+B1", "=A2+B2", "=A3+B3", "=S!C1+s!C2+'S'!C3"]))), []);
    assert.deepEqual(patternBreaks(auditGrid(columnOf(["=A1+B1", "=A2+B2", "=A3+B3", "=T!C1+T!C2+T!C3"]))).length, 1);
    assert.deepEqual(named(omittedCells(auditGrid(columnOf([1, 2, 3, "=SUM(S!C1:C2)"])))), ["C4"]);
  });

  it("names nothing for a grand total of the inputs the run reads, but still names a sum of only some of them", () => {
    const rowSums = ["=SUM(A1:C1)", "=SUM(A2:C2)", "=SUM(A3:C3)"];
    assert.deepEqual(patternBreaks(auditGrid(columnOf([...rowSums, "=SUM(A1:C3)"], 3))), []);
    assert.deepEqual(patternBreaks(auditGrid(columnOf([...rowSums, "=SUM($A$1:$C$3)"], 3))), []);
    assert.deepEqual(named(patternBreaks(auditGrid(columnOf([...rowSums, "=SUM(A3:C3)"], 3)))), ["D4"]);
    assert.deepEqual(named(patternBreaks(auditGrid(columnOf([...rowSums, "=SUM(Other!A1:C3)"], 3)))), ["D4"]);
  });

  it("names nothing for too few formulas, an empty sheet, text among formulas, or neighbours that disagree", () => {
    assert.deepEqual(patternBreaks(auditGrid([])), []);
    assert.deepEqual(patternBreaks(auditGrid(columnOf(["=A1", "=B2"]))), []);
    assert.deepEqual(patternBreaks(auditGrid(columnOf(["=A1*B1", "note", "=A3*B3"]))), []);
    assert.deepEqual(patternBreaks(auditGrid(columnOf(["=A1*B1", "=A2+B2", "=A3-B3"]))), []);
    assert.deepEqual(patternBreaks(auditGrid(columnOf(["=#REF!*2", "=#REF!*2", "=#REF!*2"]))), []);
  });
});

describe("omittedCells: formulas whose range omits adjacent numbers", () => {
  it("names =SUM(D2:D4) in D8 with D5:D7 filled, as Microsoft's example, and =SUM(B2:B5) with B6 filled", () => {
    const microsoft = [[null], [1], [2], [3], [4], [5], [6], ["=SUM(D2:D4)"]].map(([value]) => [null, null, null, value ?? null]);
    const found = omittedCells(auditGrid(microsoft));
    assert.deepEqual(named(found), ["D8"]);
    assert.deepEqual([found[0]?.reaching.top, found[0]?.reaching.bottom], [1, 6]);
    const issue = [[null], [1], [2], [3], [4], [5], ["=SUM(B2:B5)"]].map(([value]) => [null, value ?? null]);
    assert.deepEqual(named(omittedCells(auditGrid(issue))), ["B7"]);
  });

  it("names a range along a row stopping short of the formula", () => {
    assert.deepEqual(named(omittedCells(auditGrid([[1, 2, 3, "=SUM(A1:B1)"]]))), ["D1"]);
  });

  it("names nothing when the range reaches the formula, a formula or a gap lies between, or the range is one cell or elsewhere", () => {
    const reaches = [[1], [2], ["=SUM(A1:A2)"]];
    assert.deepEqual(omittedCells(auditGrid(reaches)), []);
    assert.deepEqual(omittedCells(auditGrid([[1], [2], ["=SUM(A1:A2)"], ["=AVERAGE(A1:A2)"]])), []);
    assert.deepEqual(omittedCells(auditGrid([[1], [2], [null], [3], ["=SUM(A1:A2)"]])), []);
    assert.deepEqual(
      omittedCells(
        auditGrid([
          [1, "=SUM($A$1:A1)"],
          [2, "=SUM($A$1:A2)"],
        ]),
      ),
      [],
    );
    assert.deepEqual(
      omittedCells(
        auditGrid([
          [1, 5],
          [2, 6],
          [3, "=SUM(A1:A2)"],
        ]),
      ),
      [],
    );
    assert.deepEqual(omittedCells(auditGrid([[1], [2], [3], ["=SUM(Other!A1:A2)"]])), []);
  });
});

const ownSheetBlank = (cells: ReturnType<typeof auditGrid>) => (sheet: string | null, cell: { row: number; col: number }) =>
  sheet === null ? cells.isBlankAt(cell) : null;

describe("emptyReferences: formulas reading empty cells", () => {
  it("names a formula reading one empty cell, and leaves ranges with blanks alone", () => {
    const cells = auditGrid([[10, null, "=A1+B1", "=AVERAGE(A1:B1)"]]);
    const found = emptyReferences(cells, ownSheetBlank(cells));
    assert.deepEqual(named(found), ["C1"]);
    assert.deepEqual(found[0]?.empty, [{ sheet: null, cell: { row: 0, col: 1 } }]);
  });

  it("names nothing when every cell read holds something, or the sheet read is unknown", () => {
    const cells = auditGrid([[10, 0, "=A1+B1", "=Gone!Z9"]]);
    assert.deepEqual(emptyReferences(cells, ownSheetBlank(cells)), []);
  });
});

const SEED = 1398;
const ROUNDS = 300;
const TEMPLATES: readonly ((row: number) => string)[] = [
  (row) => `=A${row}*B${row}`,
  (row) => `=A${row}+$E$1`,
  (row) => `=IF(A${row}>B${row},A${row},B${row})`,
  (row) => `=ROUND(A${row}/B${row},2)`,
  (row) => `=SUM(A${row}:B${row})*Rates!$A$1`,
];
const MIN_ROWS = 3;
const MAX_EXTRA_ROWS = 10;
const FAR = 50;
type Mutation = "reference" | "number" | "typed";

/** A column of one template, rows 1..n, with the cell at `at` changed as `mutation` says. */
function mutated(template: (row: number) => string, rows: number, at: number, mutation: Mutation): GridValue[] {
  return Array.from({ length: rows }, (_, index) => {
    const formula = template(index + 1);
    if (index !== at) return formula;
    if (mutation === "typed") return 42;
    return mutation === "number" ? formula.replace(`B${index + 1}`, "7") : formula.replace(`A${index + 1}`, `A${index + 1 + FAR}`);
  });
}

describe(`a column of one pattern reports nothing; one changed cell is named, and only it (seed ${SEED})`, () => {
  it("holds over generated columns", () => {
    const random = seededRandom(SEED);
    Array.from({ length: ROUNDS }).forEach((_, round) => {
      const [template, rows] = [pick(random, TEMPLATES), MIN_ROWS + Math.floor(random() * MAX_EXTRA_ROWS)];
      assert.deepEqual(patternBreaks(auditGrid(columnOf(mutated(template, rows, -1, "reference")))), [], `round ${round}: clean`);
      const withB = template(1).includes("B1");
      const mutation = pick<Mutation>(random, withB ? ["reference", "number", "typed"] : ["reference", "typed"]);
      const at = mutation === "typed" ? 1 + Math.floor(random() * (rows - 2)) : Math.floor(random() * rows);
      const breaks = patternBreaks(auditGrid(columnOf(mutated(template, rows, at, mutation))));
      assert.deepEqual(named(breaks), [`C${at + 1}`], `round ${round}: ${mutation} at row ${at + 1} of ${rows}, ${template(1)}`);
      assert.equal(breaks[0]?.expected, template(at + 1), `round ${round}: expected formula`);
    });
  });
});
