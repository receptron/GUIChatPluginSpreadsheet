// A sheet's notes follow their cells when rows or columns are inserted or deleted. The generated check
// prints its seed; rerun one with NOTE_SHIFT_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { withAxisChange } from "../../src/core/axisEdit.ts";
import { lastNoted, shiftedNotes } from "../../src/core/cellNoteShift.ts";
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

const generatedCell = (random: () => number): string =>
  `${pick(random, ["", "$"])}${indexToColumn(Math.floor(random() * 6))}${pick(random, ["", "$"])}${1 + Math.floor(random() * 8)}`;

/** `cell` as a person might write it: any case, spaces around it, zeros before the row. */
const writtenForm = (random: () => number, cell: string): string => {
  const cased = random() < 0.5 ? cell.toLowerCase() : cell;
  const zeroed = cased.replace(/(\d+)$/, `${pick(random, ["", "0", "00"])}$1`);
  const space = pick(random, ["", " "]);
  return `${space}${zeroed}${space}`;
};

/** Each readable note of `before` sits on its cell moved by `step` in `after`; one whose cell is deleted is gone. */
function assertMovedWithCells(before: unknown, after: unknown, step: SheetAxisChange, context: string): void {
  const moved = readCellNotes(after).notes;
  const expected = readCellNotes(before).notes.flatMap((note) => {
    const place = step.axis === "row" ? note.row : note.col;
    const deleted = step.kind === "delete" && place + 1 >= step.at && place + 1 < step.at + step.count;
    if (deleted) return [];
    const offset = place + 1 >= step.at ? (step.kind === "insert" ? step.count : -step.count) : 0;
    return [step.axis === "row" ? { row: note.row + offset, col: note.col, text: note.text } : { row: note.row, col: note.col + offset, text: note.text }];
  });
  assert.deepEqual(
    moved.map(({ row, col, text }) => ({ row, col, text })),
    expected,
    context,
  );
}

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

const edge = (cell: string): SpreadsheetSheet[] => [{ name: "S", data: [[]], notes: [{ cell, text: "edge" }] }];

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

  it("refuses an insert that would push a note past the grid, as it refuses one pushing written cells, and allows one that fits", () => {
    assert.match(String(withAxisChange(edge("XFD1"), change("column", "insert", 16384))), /push written cells or notes past/);
    assert.match(String(withAxisChange(edge("XFC1"), change("column", "insert", 1, 2))), /push written cells or notes past/);
    assert.match(String(withAxisChange(edge("A1048576"), change("row", "insert", 5))), /push written cells or notes past/);
    const fits = withAxisChange(edge("XFC1"), change("column", "insert", 1));
    if (typeof fits === "string") assert.fail(fits);
    assert.deepEqual(fits[0]?.notes, [{ cell: "XFD1", text: "edge" }]);
    const unreadable = withAxisChange([{ name: "S", data: [[]], notes: [{ cell: "XFD1:XFD2", text: "range" }] }], change("column", "insert", 1));
    assert.notEqual(typeof unreadable, "string");
    assert.equal(
      lastNoted(
        [
          { cell: "C7", text: "a" },
          { cell: "E2", text: "b" },
          { cell: "B2:C9", text: "left out" },
        ],
        "row",
      ),
      7,
    );
    assert.equal(
      lastNoted(
        [
          { cell: "C7", text: "a" },
          { cell: "E2", text: "b" },
        ],
        "column",
      ),
      5,
    );
    assert.equal(lastNoted(undefined, "row"), 0);
  });
});

describe("shiftedNotes over generated notes", () => {
  it("gives back every note after inserting and then deleting the same rows or columns, and each note stays on its value", () => {
    const seed = Number(process.env["NOTE_SHIFT_SEED"] ?? Date.now() % 100_000);
    console.log(`note shift generated seed ${seed}`);
    const random = seededRandom(seed);
    Array.from({ length: 200 }, () => {
      const notes = Array.from({ length: 1 + Math.floor(random() * 5) }, (_, index) => ({ cell: generatedCell(random), text: `n${index}` }));
      const step = change(pick(random, ["row", "column"] as const), "insert", 1 + Math.floor(random() * 9), 1 + Math.floor(random() * 3));
      const there = shiftedNotes(notes, HOME, step);
      const back = shiftedNotes(there, HOME, { ...step, kind: "delete" });
      assert.deepEqual(back, notes, `seed ${seed}: ${JSON.stringify({ notes, step })}`);
      assertMovedWithCells(notes, there, step, `seed ${seed}`);
    });
  });

  it("moves a cell written any way the reader takes (case, spaces, leading zeros) as its plain address", () => {
    const seed = Number(process.env["NOTE_SHIFT_SEED"] ?? Date.now() % 100_000);
    console.log(`note shift written-forms seed ${seed}`);
    const random = seededRandom(seed);
    Array.from({ length: 200 }, () => {
      const notes = Array.from({ length: 1 + Math.floor(random() * 5) }, (_, index) => ({
        cell: writtenForm(random, generatedCell(random)),
        text: `n${index}`,
      }));
      const step = change(
        pick(random, ["row", "column"] as const),
        pick(random, ["insert", "delete"] as const),
        1 + Math.floor(random() * 9),
        1 + Math.floor(random() * 3),
      );
      assertMovedWithCells(notes, shiftedNotes(notes, HOME, step), step, `seed ${seed}: ${JSON.stringify({ notes, step })}`);
    });
  });
});
