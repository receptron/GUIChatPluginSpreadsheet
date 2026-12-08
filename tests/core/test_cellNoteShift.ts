// A sheet's notes follow their cells when rows or columns are inserted or deleted. The generated check
// prints its seed; rerun one with NOTE_SHIFT_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { withAxisChange } from "../../src/core/axisEdit.ts";
import { shiftedNotes } from "../../src/core/cellNoteShift.ts";
import { readCellNotes } from "../../src/core/cellNotes.ts";
import { indexToColumn } from "../../src/engine/parser.ts";
import type { SheetAxisChange } from "../../src/engine/referenceShift.ts";
import type { SpreadsheetSheet } from "../../src/core/types.ts";
import { pick, seededRandom } from "../engine/seededRandom.ts";

const HOME = { sheet: "S", sheetNames: ["S", "T"] };
const change = (axis: SheetAxisChange["axis"], kind: SheetAxisChange["kind"], at: number, count = 1, sheet = "S"): SheetAxisChange => ({
  sheet,
  axis,
  kind,
  at,
  count,
});
const cellsOf = (raw: unknown): unknown[] =>
  Array.isArray(raw) ? raw.map((note: unknown) => (typeof note === "object" && note !== null && "cell" in note ? note.cell : note)) : [];

describe("shiftedNotes", () => {
  const notes = [
    { cell: "B2", text: "a" },
    { cell: "$C$5", text: "b", author: "Ana" },
    { cell: "A1", text: "c" },
  ];

  it("moves a note below or right of an insert, and leaves one before it", () => {
    assert.deepEqual(cellsOf(shiftedNotes(notes, HOME, change("row", "insert", 2, 2))), ["B4", "$C$7", "A1"]);
    assert.deepEqual(cellsOf(shiftedNotes(notes, HOME, change("column", "insert", 3))), ["B2", "$D$5", "A1"]);
  });

  it("drops a note whose row or column is deleted, and moves the ones after it back", () => {
    assert.deepEqual(cellsOf(shiftedNotes(notes, HOME, change("row", "delete", 2))), ["$C$4", "A1"]);
    assert.deepEqual(cellsOf(shiftedNotes(notes, HOME, change("column", "delete", 1, 2))), ["$A$5"]);
  });

  it("keeps the note's text and author, and changes nothing for another sheet's change", () => {
    assert.deepEqual(shiftedNotes(notes, HOME, change("row", "insert", 1)), [
      { cell: "B3", text: "a" },
      { cell: "$C$6", text: "b", author: "Ana" },
      { cell: "A2", text: "c" },
    ]);
    assert.deepEqual(shiftedNotes(notes, HOME, change("row", "insert", 1, 1, "T")), notes);
  });

  it("keeps what it cannot read as written, and anything not a list", () => {
    const odd = ["B2", { text: "no cell" }, { cell: 5, text: "x" }, { cell: "not a cell", text: "y" }];
    assert.deepEqual(shiftedNotes(odd, HOME, change("row", "insert", 1)), odd);
    const notOneCell = [
      { cell: "B2:C4", text: "range" },
      { cell: "T!B2", text: "other sheet" },
      { cell: "B:B", text: "column" },
      { cell: "2:2", text: "row" },
    ];
    assert.deepEqual(shiftedNotes(notOneCell, HOME, change("row", "insert", 2)), notOneCell);
    assert.deepEqual(shiftedNotes(notOneCell, HOME, change("column", "delete", 2)), notOneCell);
    assert.equal(shiftedNotes(undefined, HOME, change("row", "insert", 1)), undefined);
    assert.deepEqual(shiftedNotes({ cell: "B2" }, HOME, change("row", "insert", 1)), { cell: "B2" });
  });
});

describe("withAxisChange and notes", () => {
  const sheets: SpreadsheetSheet[] = [
    {
      name: "S",
      data: [
        [1, 2],
        [3, 4],
      ],
      notes: [{ cell: "B2", text: "four" }],
    },
    { name: "T", data: [[5]] },
  ];

  it("moves a sheet's notes with its cells, and leaves a sheet without notes without a list", () => {
    const result = withAxisChange(sheets, change("row", "insert", 1));
    if (typeof result === "string") assert.fail(result);
    assert.deepEqual(result[0]?.notes, [{ cell: "B3", text: "four" }]);
    assert.equal(result[0]?.data[2]?.[1], 4);
    assert.equal("notes" in (result[1] ?? {}), false);
  });
});

describe("shiftedNotes over generated notes", () => {
  it("gives back every note after inserting and then deleting the same rows or columns, and each note stays on its value", () => {
    const seed = Number(process.env["NOTE_SHIFT_SEED"] ?? Date.now() % 100_000);
    console.log(`note shift generated seed ${seed}`);
    const random = seededRandom(seed);
    Array.from({ length: 200 }, () => {
      const notes = Array.from({ length: 1 + Math.floor(random() * 5) }, (_, index) => ({
        cell: `${pick(random, ["", "$"])}${indexToColumn(Math.floor(random() * 6))}${pick(random, ["", "$"])}${1 + Math.floor(random() * 8)}`,
        text: `n${index}`,
      }));
      const step = change(pick(random, ["row", "column"] as const), "insert", 1 + Math.floor(random() * 9), 1 + Math.floor(random() * 3));
      const there = shiftedNotes(notes, HOME, step);
      const back = shiftedNotes(there, HOME, { ...step, kind: "delete" });
      assert.deepEqual(back, notes, `seed ${seed}: ${JSON.stringify({ notes, step })}`);
      const moved = readCellNotes(there).notes;
      readCellNotes(notes).notes.forEach((note, index) => {
        const offset = (step.axis === "row" ? note.row : note.col) + 1 >= step.at ? step.count : 0;
        const expected = step.axis === "row" ? { row: note.row + offset, col: note.col } : { row: note.row, col: note.col + offset };
        assert.deepEqual({ row: moved[index]?.row, col: moved[index]?.col }, expected, `seed ${seed}`);
      });
    });
  });
});
