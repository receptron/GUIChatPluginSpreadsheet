// The fill edit: the rule (fillEdit.ts) in both directions, the op through applyWorkbookEdits, and a
// generated differential against the View's own fill (cellFill.ts), cell for cell. The run prints its
// seed; rerun one with FILL_EDIT_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { FILL_CELLS_LIMIT, fillProblem, filledCells } from "../../src/core/fillEdit.ts";
import { applyWorkbookEdits } from "../../src/core/workbookEdits.ts";
import { readEdits, type WorkbookEdit } from "../../src/core/editRequests.ts";
import { copyFillWrites, fillLines, type FillDirection } from "../../src/vue/cellFill.ts";
import { effectiveWrites, withCellsWritten } from "../../src/vue/cellBlocks.ts";
import type { CellRange } from "../../src/vue/selection.ts";
import type { SpreadsheetSheet, StorableCell } from "../../src/core/types.ts";
import { forTrials, pick, type Random } from "../engine/seededRandom.ts";

const block = (top: number, left: number, bottom: number, right: number) => ({ top, left, bottom, right });

const sheet = (name: string, data: StorableCell[][], extra: Partial<SpreadsheetSheet> = {}): SpreadsheetSheet => ({ name, data, ...extra });

const fillOf = (from: string, range: string): WorkbookEdit => ({ op: "fill", from, range });

/** The sheets an edit list leaves, or the problems it was refused with. */
function edited(sheets: SpreadsheetSheet[], edits: WorkbookEdit[]): SpreadsheetSheet[] | string[] {
  const outcome = applyWorkbookEdits(sheets, edits);
  return outcome.ok ? outcome.sheets : outcome.problems;
}

function editedSheets(sheets: SpreadsheetSheet[], edits: WorkbookEdit[]): SpreadsheetSheet[] {
  const result = edited(sheets, edits);
  if (result.every((entry): entry is SpreadsheetSheet => typeof entry !== "string")) return result;
  throw new Error(`refused: ${result.join("; ")}`);
}

function problemsOf(sheets: SpreadsheetSheet[], edits: WorkbookEdit[]): string[] {
  const outcome = applyWorkbookEdits(sheets, edits);
  if (outcome.ok) throw new Error("expected the edits to be refused");
  return outcome.problems;
}

describe("fillProblem", () => {
  it("takes a range holding the block a whole number of times each way", () => {
    assert.equal(fillProblem(block(0, 0, 0, 0), block(1, 0, 9, 0)), null);
    assert.equal(fillProblem(block(0, 0, 1, 1), block(2, 0, 7, 3)), null);
    assert.equal(fillProblem(block(0, 0, 0, 2), block(1, 0, 1, 2)), null);
  });

  it("refuses a range the block does not divide, or one past the limit", () => {
    assert.match(fillProblem(block(0, 0, 1, 0), block(2, 0, 4, 0)) ?? "", /3 row\(s\) by 1 column\(s\), not a whole number of the 2 by 1/);
    assert.match(fillProblem(block(0, 0, 0, 1), block(1, 0, 1, 2)) ?? "", /1 row\(s\) by 3 column\(s\)/);
    assert.match(fillProblem(block(0, 0, 0, 0), block(0, 0, FILL_CELLS_LIMIT, 0)) ?? "", new RegExp(`more than the ${FILL_CELLS_LIMIT}`));
    assert.equal(fillProblem(block(0, 0, 0, 0), block(0, 0, FILL_CELLS_LIMIT - 1, 0)), null);
  });
});

const plan = (data: StorableCell[][], from: ReturnType<typeof block>, range: ReturnType<typeof block>, sameSheet = true) => ({
  from,
  range,
  sameSheet,
  source: data,
  target: data,
});

describe("filledCells", () => {
  it("moves relative references by each cell's distance and keeps $ parts", () => {
    const data: StorableCell[][] = [["=A1*$B1+C$1+$D$1"]];
    assert.deepEqual(filledCells(plan(data, block(0, 0, 0, 0), block(1, 0, 2, 1))), [
      { row: 1, col: 0, cell: "=A2*$B2+C$1+$D$1" },
      { row: 1, col: 1, cell: "=B2*$B2+D$1+$D$1" },
      { row: 2, col: 0, cell: "=A3*$B3+C$1+$D$1" },
      { row: 2, col: 1, cell: "=B3*$B3+D$1+$D$1" },
    ]);
  });

  it("repeats a block from the range's top-left, reading every source before writing", () => {
    const data: StorableCell[][] = [[1], ["=A1+1"]];
    assert.deepEqual(filledCells(plan(data, block(0, 0, 1, 0), block(1, 0, 4, 0))), [
      { row: 1, col: 0, cell: 1 },
      { row: 2, col: 0, cell: "=A2+1" },
      { row: 3, col: 0, cell: 1 },
      { row: 4, col: 0, cell: "=A4+1" },
    ]);
  });

  it("leaves a cell that is its own source, unless the source is on another sheet", () => {
    const data: StorableCell[][] = [[{ v: 5, f: "0.0", s: { bold: true } }]];
    assert.deepEqual(filledCells(plan(data, block(0, 0, 0, 0), block(0, 0, 1, 0))), [{ row: 1, col: 0, cell: { v: 5, f: "0.0", s: { bold: true } } }]);
    assert.deepEqual(filledCells({ ...plan(data, block(0, 0, 0, 0), block(0, 0, 0, 0), false), target: [] }), [
      { row: 0, col: 0, cell: { v: 5, f: "0.0", s: { bold: true } } },
    ]);
  });

  it("blanks a cell holding something when the source is empty, and leaves out an empty one", () => {
    const data: StorableCell[][] = [[null], ["x"], [null]];
    assert.deepEqual(filledCells(plan(data, block(0, 0, 0, 0), block(1, 0, 3, 0))), [{ row: 1, col: 0, cell: null }]);
  });

  it("moves a reference off the grid to #REF!, as Excel's copy does", () => {
    const data: StorableCell[][] = [["=A1048576"]];
    assert.deepEqual(filledCells(plan(data, block(0, 0, 0, 0), block(1, 0, 1, 0))), [{ row: 1, col: 0, cell: "=#REF!" }]);
  });
});

describe("the fill op", () => {
  const data = sheet("Data", [
    ["Qty", "Price", "Total"],
    [2, 10, "=A2*B2"],
    [3, 20, null],
    [4, 30, "old"],
  ]);

  it("writes the issue's example: one formula pattern down a column", () => {
    const [after] = editedSheets([data], [fillOf("Data!C2", "Data!C3:C4")]);
    assert.deepEqual(
      after?.data.map((row) => row[2]),
      ["Total", "=A2*B2", "=A3*B3", "=A4*B4"],
    );
  });

  it("is read from the tool call, and named among the ops", () => {
    const read = readEdits([{ op: "fill", from: "C2", range: "C3:C9" }]);
    assert.deepEqual(read, { requests: [{ op: "fill", from: "C2", range: "C3:C9" }], problems: [] });
    assert.deepEqual(readEdits([{ op: "fill", range: "C3" }]).problems, ['edit 1 (fill): "from" is missing, not text.']);
    assert.match(readEdits([{ op: "nope" }]).problems[0] ?? "", /not one of .*, fill, /);
  });

  it("reads the cell an earlier edit wrote, and copies across sheets keeping references unqualified", () => {
    const other = sheet("Other", [[null]]);
    const edits: WorkbookEdit[] = [{ op: "set", cell: "Data!C2", write: { v: "=A2+B2" } }, fillOf("Data!C2", "Other!D5:D6")];
    const [, after] = editedSheets([data, other], edits);
    assert.deepEqual(
      after?.data.slice(4).map((row) => row[3]),
      [{ v: "=B5+C5" }, { v: "=B6+C6" }],
    );
  });

  it("names what it filled among the changes", () => {
    const outcome = applyWorkbookEdits([data], [fillOf("C2", "C3:C4")]);
    assert.ok(outcome.ok);
    assert.deepEqual(outcome.changes, ["filled Data!C3:C4 from Data!C2"]);
    assert.deepEqual(
      outcome.written.map(({ row, col }) => [row, col]),
      [
        [2, 2],
        [3, 2],
      ],
    );
  });

  it("refuses a missing sheet, a bad range, an uneven block and a conflict, writing nothing", () => {
    assert.match(problemsOf([data], [fillOf("Nowhere!A1", "A2")])[0] ?? "", /no sheet named "Nowhere"/);
    assert.match(problemsOf([data], [fillOf("C2", "C3:")])[0] ?? "", /not a cell or range/);
    assert.match(problemsOf([data], [fillOf("A1:A2", "C3:C5")])[0] ?? "", /not a whole number/);
    const conflict = problemsOf([data], [{ op: "set", cell: "C3", write: { v: 1 } }, fillOf("C2", "C3:C4")]);
    assert.match(conflict[0] ?? "", /edits 1 and 2 conflict: edit 1 writes Data!C3 and edit 2 writes it too/);
    assert.match(problemsOf([data], [{ op: "clear", range: "C4" }, fillOf("C2", "C3:C4")])[0] ?? "", /edit 1 clears Data!C4/);
  });

  it("refuses to write part of an array formula, or to blank one", () => {
    const arrays = sheet(
      "Data",
      [
        ["=A2:A3*2", 1],
        [null, 2],
      ],
      { arrayFormulas: ["A1:A2"] },
    );
    assert.match(problemsOf([arrays], [fillOf("B1", "A2")])[0] ?? "", /Data!A2: .*A1:A2/);
    assert.match(problemsOf([arrays], [fillOf("C2", "A1")])[0] ?? "", /Data!A1: .*A1:A2/);
  });
});

// The differential: the View's fill down / right over a selection, and the fill op copying the
// selection's first row (column) over the rest, must leave the same cells.

const CASES = 300;
// About three in five generated selections have a row (column) to fill: chance stays far above a third,
// while half lies within its reach. A generator that stops filling falls below; one direction alone, mostly.
const FILLED_FLOOR = CASES / 3;
const SEED = Number(process.env["FILL_EDIT_SEED"] ?? Date.now() % 1_000_000);
const ROWS = 7;
const COLUMNS = 5;

const below = (random: Random, limit: number): number => Math.floor(random() * limit);

function randomFormula(random: Random): string {
  const ref = () => `${pick(random, ["", "$"])}${pick(random, ["A", "B", "C", "D"])}${pick(random, ["", "$"])}${1 + below(random, ROWS)}`;
  return pick<() => string>(random, [
    () => `=${ref()}*2`,
    () => `=SUM(${ref()}:${ref()})`,
    () => `=Other!${ref()}+${ref()}`,
    () => `="${ref()}"&${ref()}`,
    () => `=IF(${ref()}>1,${ref()},"")`,
  ])();
}

function randomCell(random: Random): StorableCell {
  return pick<() => StorableCell>(random, [
    () => null,
    () => below(random, 50),
    () => pick(random, ["x", "", "it's"]),
    () => randomFormula(random),
    () => ({ v: randomFormula(random), f: "0.0" }),
    () => ({ v: below(random, 9), s: { bold: true } }),
  ])();
}

const randomData = (random: Random): StorableCell[][] =>
  Array.from({ length: below(random, ROWS + 1) }, () => Array.from({ length: below(random, COLUMNS + 1) }, () => randomCell(random)));

function randomRange(random: Random): CellRange {
  const [top, left] = [below(random, ROWS), below(random, COLUMNS)];
  return { top, left, bottom: top + below(random, ROWS - top), right: left + below(random, COLUMNS - left) };
}

/** Cells by place, nulls left out: a sheet's data without its padding. */
const cellsByPlace = (data: readonly (readonly StorableCell[])[]): Record<string, StorableCell> =>
  Object.fromEntries(data.flatMap((row, r) => row.flatMap((cell, c) => (cell === null || cell === undefined ? [] : [[`${r}:${c}`, cell]]))));

const a1 = (row: number, col: number): string => `${String.fromCharCode("A".charCodeAt(0) + col)}${row + 1}`;

/** The fill op the View's fill of `range` amounts to: its first row (column) over the rest; null when there is no rest. */
function opFor(range: CellRange, direction: FillDirection): WorkbookEdit | null {
  const down = direction === "down";
  if (down ? range.bottom === range.top : range.right === range.left) return null;
  const fromEnd = down ? a1(range.top, range.right) : a1(range.bottom, range.left);
  const rangeStart = down ? a1(range.top + 1, range.left) : a1(range.top, range.left + 1);
  return fillOf(`Data!${a1(range.top, range.left)}:${fromEnd}`, `Data!${rangeStart}:${a1(range.bottom, range.right)}`);
}

describe(`the fill op against the View's fill (seed ${SEED})`, () => {
  it(`leaves the same cells on ${CASES} generated sheets and selections`, () => {
    const compared = { cases: 0 };
    forTrials(SEED, CASES, (random) => {
      const data = randomData(random);
      const [range, direction] = [randomRange(random), pick<FillDirection>(random, ["down", "right"])];
      const view = withCellsWritten(data, effectiveWrites(data, copyFillWrites(data, fillLines(range, direction))));
      const edit = opFor(range, direction);
      const op = edit === null ? data : (editedSheets([sheet("Data", structuredClone(data)), sheet("Other", [[]])], [edit])[0]?.data ?? []);
      assert.deepEqual(cellsByPlace(op), cellsByPlace(view), JSON.stringify({ data, range, direction }));
      compared.cases += edit === null ? 0 : 1;
    });
    assert.ok(compared.cases >= FILLED_FLOOR, `only ${compared.cases} cases filled anything`);
  });
});
