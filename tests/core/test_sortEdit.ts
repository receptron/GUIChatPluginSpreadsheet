// The sort edit: the rule (sortEdit.ts, sortRequest.ts) in both directions, the op through applyWorkbookEdits, and
// a generated property against the engine's own =SORTBY over the same keys. The run prints its seed; rerun one
// with SORT_EDIT_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { SORT_KEYS_LIMIT, sortKeysProblem, sortObstacle, sortedBlocks, sortedNotes, sortedOrder, sortedWrites } from "../../src/core/sortEdit.ts";
import { sortKeysOf } from "../../src/core/sortRequest.ts";
import { applyWorkbookEdits } from "../../src/core/workbookEdits.ts";
import { readEdits } from "../../src/core/editRequests.ts";
import { calculatedWorkbook } from "../../src/core/workbookCells.ts";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.ts";
import { NA_ERROR } from "../../src/engine/spreadsheet-errors.ts";
import { indexToColumn } from "../../src/engine/parser.ts";
import { isRecord } from "../../src/engine/guards.ts";
import type { SpreadsheetSheet, StorableCell } from "../../src/core/types.ts";
import { forTrials, pick, type Random } from "../engine/seededRandom.ts";

const block = (top: number, left: number, bottom: number, right: number) => ({ top, left, bottom, right });

/** A reading of one column of values; `undefined` is a blank cell. */
const columnReading = (values: readonly unknown[]) => ({
  valueAt: (row: number) => values[row] ?? "",
  blankAt: (row: number) => values[row] === undefined,
  styleAt: () => null,
});

const valueOf = (cell: StorableCell | undefined): unknown => (isRecord(cell) ? cell["v"] : cell);

/** The workbook an edit list leaves, read from the tool call's raw entries. */
function sorted(sheets: SpreadsheetSheet[], raw: unknown[]): SpreadsheetSheet[] {
  const read = readEdits(raw);
  assert.deepEqual(read.problems, []);
  const outcome = applyWorkbookEdits(sheets, read.requests);
  if (!outcome.ok) throw new Error(outcome.problems.join("; "));
  return outcome.sheets;
}

function refusal(sheets: SpreadsheetSheet[], raw: unknown[]): string {
  const read = readEdits(raw);
  if (read.problems.length > 0) return read.problems.join("; ");
  const outcome = applyWorkbookEdits(sheets, read.requests);
  if (outcome.ok) throw new Error("expected a refusal");
  return outcome.problems.join("; ");
}

const sortOf = (range: string, ...by: { column: string; descending?: boolean }[]) => ({ op: "sort", range, by });

describe("sortedOrder", () => {
  it("puts numbers, then text without regard to case, then logical values, then errors, a blank last", () => {
    const values = ["b", 2, undefined, true, NA_ERROR, "A", 1];
    assert.deepEqual(sortedOrder(block(0, 0, 6, 0), [{ column: 0, descending: false }], columnReading(values)), [6, 1, 5, 0, 3, 4, 2]);
  });

  it("reverses values descending but keeps errors after them and a blank last", () => {
    const values = [1, undefined, NA_ERROR, 3, "x"];
    assert.deepEqual(sortedOrder(block(0, 0, 4, 0), [{ column: 0, descending: true }], columnReading(values)), [4, 3, 0, 2, 1]);
  });

  it("keeps ties in their order and breaks them by the next key", () => {
    const first = [2, 1, 2, 1];
    const second = ["b", "z", "a", "y"];
    const reading = { valueAt: (row: number, col: number) => (col === 0 ? first[row] : second[row]), blankAt: () => false, styleAt: () => null };
    assert.deepEqual(sortedOrder(block(0, 0, 3, 1), [{ column: 0, descending: false }], reading), [1, 3, 0, 2]);
    const both = [
      { column: 0, descending: true },
      { column: 1, descending: false },
    ];
    assert.deepEqual(sortedOrder(block(0, 0, 3, 1), both, reading), [2, 0, 3, 1]);
  });

  it("reads sheet rows from the range's top, and a formula's empty text is not blank", () => {
    const values = [undefined, undefined, "", 5];
    const reading = { valueAt: (row: number) => values[row] ?? "", blankAt: (row: number) => row === 1, styleAt: () => null };
    assert.deepEqual(sortedOrder(block(1, 0, 3, 0), [{ column: 0, descending: false }], reading), [3, 2, 1]);
  });
});

describe("sortKeysProblem and sortKeysOf", () => {
  it("takes one to Excel's limit of levels, each a column of the range", () => {
    assert.equal(sortKeysProblem(block(0, 1, 5, 3), [{ column: 3, descending: false }]), null);
    assert.match(sortKeysProblem(block(0, 1, 5, 3), []) ?? "", /names no column/);
    assert.match(sortKeysProblem(block(0, 1, 5, 3), [{ column: 0, descending: false }]) ?? "", /outside the range/);
    const many = Array.from({ length: SORT_KEYS_LIMIT + 1 }, () => ({ column: 1, descending: false }));
    assert.match(sortKeysProblem(block(0, 1, 5, 3), many) ?? "", new RegExp(`more than the ${SORT_KEYS_LIMIT}`));
    assert.equal(sortKeysProblem(block(0, 1, 5, 3), many.slice(1)), null);
  });

  it("reads column letters in any case, descending defaulting to false", () => {
    assert.deepEqual(sortKeysOf([{ column: "c" }, { column: "$AB", descending: true }]), [
      { column: 2, descending: false },
      { column: 27, descending: true },
    ]);
  });

  it("names what it cannot read", () => {
    assert.match(String(sortKeysOf(undefined)), /"by" is missing/);
    assert.match(String(sortKeysOf(["C"])), /entry 1 of "by" is the text "C", not an object/);
    assert.match(String(sortKeysOf([{ column: 3 }])), /"column" is the number 3, not a column letter/);
    assert.match(String(sortKeysOf([{ column: "C3" }])), /not a column letter/);
    assert.match(String(sortKeysOf([{ column: "XFE" }])), /not a column letter/);
    assert.match(String(sortKeysOf([{ column: "C", descending: "yes" }])), /"descending" is the text "yes", not true or false/);
  });
});

describe("sortObstacle", () => {
  const none = { hidden: () => false, merges: [], arrays: [], spills: [] };
  it("lets a range nothing blocks through", () => assert.equal(sortObstacle(block(1, 0, 4, 2), none), null));

  it("refuses a hidden row, a merged block, an array formula or a spill overlapping the range", () => {
    assert.match(sortObstacle(block(1, 0, 4, 2), { ...none, hidden: (row) => row === 3 }) ?? "", /row 4 of the range is hidden/);
    assert.match(sortObstacle(block(1, 0, 4, 2), { ...none, merges: [block(4, 2, 5, 3)] }) ?? "", /merged block/);
    assert.match(sortObstacle(block(1, 0, 4, 2), { ...none, arrays: [block(0, 0, 1, 0)] }) ?? "", /array formula/);
    assert.match(sortObstacle(block(1, 0, 4, 2), { ...none, spills: [block(2, 1, 3, 1)] }) ?? "", /spilled answer/);
    assert.equal(sortObstacle(block(1, 0, 4, 2), { ...none, merges: [block(5, 0, 6, 2)], arrays: [block(1, 3, 4, 3)] }), null);
  });
});

describe("sortedWrites and sortedNotes", () => {
  it("moves whole cells, a formula's relative references with its row and $ parts kept; a row that stays writes nothing", () => {
    const data: StorableCell[][] = [["h"], [{ v: "=B2*$C$1+A1", s: { bold: true } }], [3], [null]];
    assert.deepEqual(sortedWrites(data, block(1, 0, 3, 0), [2, 1, 3]), [
      { row: 1, col: 0, cell: 3 },
      { row: 2, col: 0, cell: { v: "=B3*$C$1+A2", s: { bold: true } } },
    ]);
  });

  it("moves the notes on the range's cells and leaves the rest as written", () => {
    const notes = [{ cell: "A2", text: "first" }, { cell: "$B3", text: "kept" }, { cell: "D2", text: "outside" }, "junk"];
    assert.deepEqual(sortedNotes(notes, block(1, 0, 2, 1), [2, 1]), [
      { cell: "A3", text: "first" },
      { cell: "B2", text: "kept" },
      { cell: "D2", text: "outside" },
      "junk",
    ]);
    assert.equal(sortedNotes(undefined, block(1, 0, 2, 1), [2, 1]), undefined);
  });
});

const data = (): SpreadsheetSheet => ({
  name: "Data",
  data: [
    ["Item", "Qty", "Price", "Total", "Side"],
    ["b", 2, 10, "=B2*C2", "x"],
    ["a", 3, 20, "=B3*C3", "y"],
    [{ v: "c", s: { bold: true } }, 1, 30, "=B4*C4", "z"],
  ],
  notes: [{ cell: "A3", text: "note on a" }],
});
const summary: SpreadsheetSheet = { name: "Summary", data: [["=Data!A2", "=SUM(Data!D2:D4)"]] };

describe("the sort op", () => {
  it("reorders the range's rows whole, formulas reading their own row, notes along, other columns and sheets as they were", () => {
    const [after, other] = sorted([data(), summary], [sortOf("Data!A2:D4", { column: "A" })]);
    assert.deepEqual(after?.data, [
      ["Item", "Qty", "Price", "Total", "Side"],
      ["a", 3, 20, "=B2*C2", "x"],
      ["b", 2, 10, "=B3*C3", "y"],
      [{ v: "c", s: { bold: true } }, 1, 30, "=B4*C4", "z"],
    ]);
    assert.deepEqual(after?.notes, [{ cell: "A2", text: "note on a" }]);
    assert.deepEqual(other?.data, summary.data, "a reference into the range keeps its address, as in Excel");
  });

  it("sorts by calculated values, descending, and names the sort among the changes", () => {
    const outcome = applyWorkbookEdits([data()], readEdits([sortOf("A2:D4", { column: "D", descending: true })]).requests);
    assert.ok(outcome.ok);
    assert.deepEqual(
      outcome.sheets[0]?.data.slice(1).map((row) => valueOf(row[0])),
      ["a", "c", "b"],
    );
    assert.deepEqual(outcome.changes, ["sorted Data!A2:D4 by D descending"]);
    assert.ok(outcome.written.length > 0);
  });

  it("counts as written only the cells of rows that moved", () => {
    const outcome = applyWorkbookEdits([data()], readEdits([sortOf("A2:D4", { column: "A" })]).requests);
    assert.ok(outcome.ok);
    assert.deepEqual(
      outcome.written.map(({ row, col }) => `${row}:${col}`),
      ["1:0", "1:1", "1:2", "1:3", "2:0", "2:1", "2:2", "2:3"],
    );
  });

  it("sorts what an earlier edit appended, and refuses a later write of a cell it moved", () => {
    const [after] = sorted([data()], [{ op: "appendRows", sheet: "Data", rows: [["0", 9, 1, "=B5*C5"]] }, sortOf("A2:D5", { column: "B" })]);
    assert.deepEqual(
      after?.data.slice(1).map((row) => valueOf(row[1])),
      [1, 2, 3, 9],
    );
    const later = refusal([data()], [sortOf("A2:D4", { column: "A" }), { op: "set", cell: "A2", v: "z" }]);
    assert.match(later, /edits 1 and 2 conflict: edit 1 writes Data!A2/);
  });

  it("covers only the rows the sheet holds, so a whole-column range sorts the data", () => {
    const [after] = sorted([data()], [sortOf("Data!A2:D1048576", { column: "C", descending: true })]);
    assert.deepEqual(
      after?.data.slice(1).map((row) => valueOf(row[2])),
      [30, 20, 10],
    );
    assert.equal(after?.data.length, 4);
  });

  it("refuses a hidden row, a merged block, an array formula, a spill and a key outside the range, writing nothing", () => {
    assert.match(refusal([{ ...data(), rows: [{ row: 3, hidden: true }] }], [sortOf("A2:D4", { column: "A" })]), /row 3 of the range is hidden/);
    assert.match(refusal([{ ...data(), merges: ["A3:B3"] }], [sortOf("A2:D4", { column: "A" })]), /merged block/);
    assert.match(refusal([{ ...data(), arrayFormulas: ["E2:E3"] }], [sortOf("A2:E4", { column: "A" })]), /array formula/);
    const spilling = data();
    spilling.data[1]?.splice(4, 1, "=SEQUENCE(2)");
    spilling.data[2]?.splice(4, 1, null);
    assert.match(refusal([spilling], [sortOf("A2:E4", { column: "A" })]), /spilled answer/);
    assert.match(refusal([data()], [sortOf("A2:D4", { column: "F" })]), /outside the range/);
    assert.match(refusal([data()], [{ op: "sort", range: "A2:D4" }]), /edit 1 \(sort\): "by" is missing/);
  });
});

// The property: sorting a range by keys lands its id column in the order =SORTBY over the same keys answers.

const CASES = 150;
const SEED = Number(process.env["SORT_EDIT_SEED"] ?? Date.now() % 1_000_000);
const KEY_COLUMNS = 3;

function randomKeyCell(random: Random): StorableCell {
  return pick<() => StorableCell>(random, [
    () => null,
    () => Math.floor(random() * 5) - 2,
    () => pick(random, ["apple", "Apple", "APPLE", "b", "item 10", "item 9", "ｂ", "あ", "ア"]),
    () => random() < 0.5,
    () => pick(random, ["=1/0", "=NA()", '=""', "=2*3", '="x"&"y"']),
  ])();
}

const randomRows = (random: Random): StorableCell[][] =>
  Array.from({ length: 2 + Math.floor(random() * 10) }, (_, index) => [index + 1, ...Array.from({ length: KEY_COLUMNS }, () => randomKeyCell(random))]);

function randomBy(random: Random): { column: number; descending: boolean }[] {
  const columns = [1, 2, 3].toSorted(() => random() - 0.5).slice(0, 1 + Math.floor(random() * KEY_COLUMNS));
  return columns.map((column) => ({ column, descending: random() < 0.5 }));
}

/** The ids =SORTBY answers for `rows` placed at A1 sorted by `by`. */
function sortByIds(rows: StorableCell[][], by: { column: number; descending: boolean }[]): unknown[] {
  const last = rows.length;
  const keys = by.map(({ column, descending }) => `Data!${indexToColumn(column)}1:${indexToColumn(column)}${last},${descending ? -1 : 1}`);
  const sheets: SpreadsheetSheet[] = [
    { name: "Data", data: rows },
    { name: "Check", data: [[`=SORTBY(Data!A1:A${last},${keys.join(",")})`]] },
  ];
  return calculatedWorkbook(sheets, NO_CUSTOM_FUNCTIONS).calculated[1]?.map((row) => row[0]) ?? [];
}

describe(`the sort op against =SORTBY (seed ${SEED})`, () => {
  it(`lands the rows in SORTBY's order on ${CASES} generated tables`, () => {
    console.log(`SORT_EDIT_SEED=${SEED}`);
    forTrials(SEED, CASES, (random) => {
      const rows = randomRows(random);
      const by = randomBy(random);
      const expected = sortByIds(structuredClone(rows), by);
      const range = `Data!A1:${indexToColumn(KEY_COLUMNS)}${rows.length}`;
      const edit = sortOf(range, ...by.map(({ column, descending }) => ({ column: indexToColumn(column), descending })));
      const [after] = sorted([{ name: "Data", data: structuredClone(rows) }], [edit]);
      assert.deepEqual(
        after?.data.map((row) => valueOf(row[0])),
        expected,
        JSON.stringify({ rows, by }),
      );
    });
  });
});

describe("sortedBlocks", () => {
  it("keeps a block outside the range, and moves each of its rows inside the range with that row", () => {
    assert.deepEqual(sortedBlocks(block(9, 0, 9, 2), block(1, 0, 3, 1), [3, 1, 2]), [block(9, 0, 9, 2)]);
    assert.deepEqual(sortedBlocks(block(3, 0, 3, 1), block(1, 0, 3, 1), [3, 1, 2]), [block(1, 0, 1, 1)]);
  });

  it("splits a block crossing the range into the parts around it and its moved rows", () => {
    assert.deepEqual(sortedBlocks(block(0, 1, 4, 3), block(1, 0, 3, 1), [3, 1, 2]), [
      block(0, 1, 0, 3),
      block(4, 1, 4, 3),
      block(1, 2, 3, 3),
      block(2, 1, 2, 1),
      block(3, 1, 3, 1),
      block(1, 1, 1, 1),
    ]);
  });
});

describe("a clear before a sort", () => {
  it("follows its rows, so a later write where the cleared cell landed conflicts", () => {
    const sheet: SpreadsheetSheet = {
      name: "Data",
      data: [
        ["h", "k"],
        [null, 2],
        ["y", 1],
      ],
    };
    const raw = [{ op: "clear", range: "Data!A3" }, sortOf("Data!A2:B3", { column: "B" }), { op: "set", cell: "Data!A2", v: "later" }];
    assert.match(refusal([sheet], raw), /edits 1 and 3 conflict: edit 1 clears Data!A2/);
    const [after] = sorted([sheet], [raw[0], raw[1], { op: "set", cell: "Data!A3", v: "later" }]);
    assert.deepEqual(after?.data.slice(1), [
      [null, 1],
      [{ v: "later" }, 2],
    ]);
  });
});
