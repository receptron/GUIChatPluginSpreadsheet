import { describe, it } from "node:test";
import assert from "node:assert/strict";
import "../../src/engine/functions/index.js";
import { noteAt, readCellNotes, readNoteCell } from "../../src/core/cellNotes.js";
import { cellNoteProblems, cellNoteProblemsNote } from "../../src/core/cellNoteProblems.js";
import { explainCells } from "../../src/core/explainCells.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";
import { pick, seededRandom, type Random } from "../engine/seededRandom.js";

describe("readNoteCell", () => {
  it("reads one A1 cell, absolute or not, in either case", () => {
    assert.deepEqual(readNoteCell("B3"), { row: 2, col: 1 });
    assert.deepEqual(readNoteCell(" $aa$10 "), { row: 9, col: 26 });
    assert.deepEqual(readNoteCell("XFD1048576"), { row: 1_048_575, col: 16_383 });
  });

  it("reads nothing else: ranges, other sheets, past the grid, row 0, non-text", () => {
    ["B3:C4", "S!B3", "XFE1", "A1048577", "A0", "B", "3", "", "R1C1", 3, null, undefined, {}, ["B3"]].forEach((raw) =>
      assert.equal(readNoteCell(raw), null, JSON.stringify(raw)),
    );
  });
});

describe("readCellNotes", () => {
  it("reads notes in the order written, with their authors", () => {
    const { notes, problems } = readCellNotes([
      { cell: "B3", text: "From the 2024 report", author: "Analyst" },
      { cell: "A1", text: "Line one\nLine two" },
    ]);
    assert.deepEqual(notes, [
      { row: 2, col: 1, text: "From the 2024 report", author: "Analyst" },
      { row: 0, col: 0, text: "Line one\nLine two" },
    ]);
    assert.deepEqual(problems, []);
  });

  it("reads a blank author as none, as the card and the Excel note show it", () => {
    const { notes, problems } = readCellNotes([
      { cell: "A1", text: "memo", author: "" },
      { cell: "A2", text: "memo", author: "  " },
    ]);
    assert.deepEqual(notes, [
      { row: 0, col: 0, text: "memo" },
      { row: 1, col: 0, text: "memo" },
    ]);
    assert.deepEqual(problems, []);
  });

  it("has nothing to say about a sheet without notes", () => {
    assert.deepEqual(readCellNotes(undefined), { notes: [], problems: [] });
    assert.deepEqual(readCellNotes([]), { notes: [], problems: [] });
  });

  it("names each entry it leaves out and keeps the rest", () => {
    const { notes, problems } = readCellNotes([
      "B3",
      { cell: "B3:C4", text: "x" },
      { cell: "B3", text: "" },
      { cell: "B3", text: "   " },
      { cell: "B3", text: 5 },
      { cell: "B3", text: "kept", author: 7 },
      { cell: "$B$3", text: "second on B3" },
      null,
    ]);
    assert.deepEqual(notes, [{ row: 2, col: 1, text: "kept" }]);
    assert.deepEqual(problems, [
      "note 1: is not an object such as {cell, text}",
      'note 2: cell "B3:C4" is not one cell on this sheet such as B3',
      'note 3: text "" is not text',
      'note 4: text "   " is not text',
      "note 5: text 5 is not text",
      "note 6: author 7 is not text and is left out",
      "note 7: B3 already has note 6; this one is left out",
      "note 8: is not an object such as {cell, text}",
    ]);
  });

  it("names a list that is not one", () => {
    assert.deepEqual(readCellNotes({ cell: "B3", text: "x" }).problems, ['notes must be a list, not {"cell":"B3","text":"x"}']);
    assert.deepEqual(readCellNotes("B3").notes, []);
  });

  it("reads a hole in the list as an entry left out", () => {
    const sparse = [
      { cell: "A1", text: "a" },
      { cell: "A2", text: "b" },
      { cell: "A3", text: "c" },
    ];
    Reflect.deleteProperty(sparse, 1);
    const { notes, problems } = readCellNotes(sparse);
    assert.equal(notes.length, 2);
    assert.deepEqual(problems, ["note 2: is not an object such as {cell, text}"]);
  });

  it("finds the note on a cell", () => {
    const { notes } = readCellNotes([{ cell: "C2", text: "here" }]);
    assert.equal(noteAt(notes, 1, 2)?.text, "here");
    assert.equal(noteAt(notes, 2, 1), undefined);
  });
});

const GARBAGE: readonly unknown[] = [null, 0, 1.5, true, "", "B3", "zz9", "A1:B2", [], {}, ["x"], { text: "t" }, "\u0000"];

// `pick` cannot hand back undefined, so it is drawn on its own.
const garbage = (random: Random): unknown => (random() < 0.1 ? undefined : pick(random, GARBAGE));

/** A random entry: a good note, or one with any part broken. */
function entryOf(random: Random): unknown {
  const cell = random() < 0.7 ? `${pick(random, ["A", "B", "$C", "aa", "XFD"])}${1 + Math.floor(random() * 30)}` : garbage(random);
  const text = random() < 0.8 ? `note ${Math.floor(random() * 1000)}` : garbage(random);
  const entry: Record<string, unknown> = { cell, text };
  if (random() < 0.3) entry["author"] = random() < 0.7 ? "Analyst" : garbage(random);
  return random() < 0.9 ? entry : garbage(random);
}

const SEED = Number(process.env["CELL_NOTES_SEED"] ?? Date.now() % 1_000_000);

describe("readCellNotes over generated entries", () => {
  it("never throws, keeps one note per cell, and keeps or names every entry", () => {
    console.log(`CELL_NOTES_SEED=${SEED}`);
    const random = seededRandom(SEED);
    Array.from({ length: 300 }, () => Array.from({ length: Math.floor(random() * 12) }, () => entryOf(random))).forEach((entries) => {
      const { notes, problems } = readCellNotes(entries);
      const cells = new Set(notes.map((note) => `${note.row},${note.col}`));
      assert.equal(cells.size, notes.length, `seed ${SEED}: two notes on one cell`);
      const leftOut = problems.filter((problem) => !problem.includes("author")).length;
      assert.equal(notes.length + leftOut, entries.length, `seed ${SEED}: ${JSON.stringify(entries)}`);
      notes.forEach((note) => assert.ok(note.text.trim() !== "" && (note.author === undefined || typeof note.author === "string"), `seed ${SEED}`));
    });
  });
});

const sheet = (name: string, notes: unknown): SpreadsheetSheet => ({ name, data: [[{ v: 1 }, { v: "=A1*2" }]], notes });

describe("cellNoteProblems", () => {
  it("names unreadable notes sheet by sheet, and says nothing without any", () => {
    const found = cellNoteProblems([sheet("Inputs", [{ cell: "Z", text: "x" }]), sheet("Model", [{ cell: "A1", text: "fine" }])]);
    assert.deepEqual(found, { count: 1, samples: ['Inputs: note 1: cell "Z" is not one cell on this sheet such as B3'] });
    assert.match(cellNoteProblemsNote(found), /^ 1 note part\(s\) could not be read; a note that cannot be read is not shown: Inputs: note 1/);
    assert.equal(cellNoteProblemsNote(cellNoteProblems([sheet("S", undefined)])), "");
  });

  it("counts past the samples it names", () => {
    const many = Array.from({ length: 7 }, () => "bad");
    assert.match(cellNoteProblemsNote(cellNoteProblems([sheet("S", many)])), /, and 2 more\.$/);
  });
});

describe("explainCells with notes", () => {
  it("ends a cell's explanation with its note and author", () => {
    const sheets = [
      sheet("Model", [
        { cell: "B1", text: 'Doubles A1 ("base")', author: "Ana" },
        { cell: "A1", text: "Input" },
      ]),
    ];
    assert.match(explainCells(sheets, ["B1"])[0] ?? "", /^Model!B1 = 2, from =A1\*2\..* Its note by "Ana": "Doubles A1 \(\\"base\\"\)"\.$/);
    assert.equal(explainCells(sheets, ["A1"])[0], 'Model!A1 = 1, a value, not a formula. Its note: "Input".');
  });

  it("names no author for a note whose author is blank", () => {
    const sheets = [sheet("Model", [{ cell: "A1", text: "memo", author: "" }])];
    assert.equal(explainCells(sheets, ["A1"])[0], 'Model!A1 = 1, a value, not a formula. Its note: "memo".');
  });

  it("explains a blank noted cell and leaves a cell without a note as it was", () => {
    const sheets = [sheet("Model", [{ cell: "C5", text: "Fill in later" }])];
    assert.equal(explainCells(sheets, ["C5"])[0], 'Model!C5 is blank. Its note: "Fill in later".');
    assert.equal(explainCells(sheets, ["A1"])[0], "Model!A1 = 1, a value, not a formula.");
  });
});
