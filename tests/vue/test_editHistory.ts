// The undo and redo stacks, alone and over generated edit sequences: undoing every edit gives back
// the first workbook, redoing them the last, and a new edit after an undo cannot be redone over.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { EMPTY_HISTORY, MAX_UNDO_EDITS, redoStep, undoStep, withEdit, type Edit, type EditHistory } from "../../src/vue/editHistory.ts";
import { cellChanges, withCellChanges, type ChangeSide } from "../../src/vue/cellChanges.ts";
import type { SpreadsheetSheet, StorableCell } from "../../src/core/types.ts";
import { pick, seededRandom, type Random } from "../engine/seededRandom.ts";

const edit = (value: number): Edit => [{ sheet: 0, row: 0, col: 0, before: value - 1, after: value }];

describe("withEdit", () => {
  it("adds the edit to undo and empties redo", () => {
    const undone: EditHistory = { done: [edit(1)], undone: [edit(2)] };
    assert.deepEqual(withEdit(undone, edit(3)), { done: [edit(1), edit(3)], undone: [] });
  });

  it("leaves the history alone for an edit of no cells", () => {
    const history: EditHistory = { done: [edit(1)], undone: [edit(2)] };
    assert.equal(withEdit(history, []), history);
  });

  it("drops the oldest edit past the limit", () => {
    const full = [1, 2, 3].reduce((history, value) => withEdit(history, edit(value), 2), EMPTY_HISTORY);
    assert.deepEqual(full.done, [edit(2), edit(3)]);
    const kept = Array.from({ length: MAX_UNDO_EDITS + 1 }, (_, index) => index).reduce((history, value) => withEdit(history, edit(value)), EMPTY_HISTORY);
    assert.equal(kept.done.length, MAX_UNDO_EDITS);
    assert.deepEqual(kept.done[0], edit(1));
  });
});

describe("undoStep and redoStep", () => {
  it("answer null with nothing to step", () => {
    assert.equal(undoStep(EMPTY_HISTORY), null);
    assert.equal(redoStep(EMPTY_HISTORY), null);
    assert.equal(redoStep(withEdit(EMPTY_HISTORY, edit(1))), null);
  });

  it("move the latest edit between the stacks, each undoing the other", () => {
    const history = withEdit(withEdit(EMPTY_HISTORY, edit(1)), edit(2));
    const undone = undoStep(history);
    assert.deepEqual(undone, { edit: edit(2), history: { done: [edit(1)], undone: [edit(2)] } });
    const twice = undone ? undoStep(undone.history) : null;
    assert.deepEqual(twice?.history, { done: [], undone: [edit(2), edit(1)] });
    const redone = twice ? redoStep(twice.history) : null;
    assert.deepEqual(redone, { edit: edit(1), history: { done: [edit(1)], undone: [edit(2)] } });
  });
});

// Generated: a workbook, a run of cell edits recorded as the View records them, then stepping.
const GENERATED_RUNS = 200;
const EDITS_PER_RUN = 12;
const baseSeed = Number(process.env.EDIT_HISTORY_SEED ?? Date.now() % 1_000_000);

const CELLS: readonly StorableCell[] = [null, 0, 1, -2.5, "", "a", "A", "=A1+1", true, false, { v: 1 }, { v: 1, f: "0%" }, { v: "x", s: { bold: true } }, {}];

function generatedBook(random: Random): SpreadsheetSheet[] {
  const sheetCount = 1 + Math.floor(random() * 2);
  return Array.from({ length: sheetCount }, (_, index) => ({
    name: `S${index}`,
    data: Array.from({ length: 1 + Math.floor(random() * 3) }, () => Array.from({ length: 1 + Math.floor(random() * 3) }, () => pick(random, CELLS))),
  }));
}

function editedBook(random: Random, sheets: SpreadsheetSheet[]): SpreadsheetSheet[] {
  const copy: SpreadsheetSheet[] = JSON.parse(JSON.stringify(sheets));
  Array.from({ length: 1 + Math.floor(random() * 2) }).forEach(() => {
    const sheet = pick(random, copy);
    const row = pick(random, sheet.data);
    row[Math.floor(random() * row.length)] = pick(random, CELLS);
  });
  return copy;
}

const stepped = (sheets: SpreadsheetSheet[] | null, step: Edit, side: ChangeSide): SpreadsheetSheet[] | null =>
  sheets ? withCellChanges(sheets, step, side) : null;

function undoAll(history: EditHistory, sheets: SpreadsheetSheet[]): { history: EditHistory; sheets: SpreadsheetSheet[] | null } {
  const step = undoStep(history);
  return step ? undoAll(step.history, stepped(sheets, step.edit, "before") ?? []) : { history, sheets };
}

function redoAll(history: EditHistory, sheets: SpreadsheetSheet[]): { history: EditHistory; sheets: SpreadsheetSheet[] | null } {
  const step = redoStep(history);
  return step ? redoAll(step.history, stepped(sheets, step.edit, "after") ?? []) : { history, sheets };
}

function recordedRun(random: Random) {
  const first = generatedBook(random);
  const books = [first];
  const history = Array.from({ length: EDITS_PER_RUN }).reduce<EditHistory>((recorded) => {
    const before = books.at(-1) ?? first;
    const after = editedBook(random, before);
    books.push(after);
    return withEdit(recorded, cellChanges(before, after) ?? []);
  }, EMPTY_HISTORY);
  return { books, history };
}

describe(`undo and redo over generated edit runs (seed ${baseSeed})`, () => {
  it("undoing every edit gives back the first workbook, and redoing them the last", () => {
    const random = seededRandom(baseSeed);
    Array.from({ length: GENERATED_RUNS }).forEach(() => {
      const { books, history } = recordedRun(random);
      const last = books.at(-1) ?? [];
      const back = undoAll(history, last);
      assert.deepEqual(back.sheets, books[0], `seed ${baseSeed}`);
      assert.deepEqual(redoAll(back.history, back.sheets ?? []).sheets, last, `seed ${baseSeed}`);
    });
  });

  it("each undo gives back the workbook before its edit, skipping edits that changed nothing", () => {
    const random = seededRandom(baseSeed);
    Array.from({ length: GENERATED_RUNS }).forEach(() => {
      const { books, history } = recordedRun(random);
      const distinct = books.filter((sheets, index) => index === 0 || JSON.stringify(sheets) !== JSON.stringify(books[index - 1]));
      const step = undoStep(history);
      if (!step) return assert.equal(distinct.length, 1, `seed ${baseSeed}`);
      assert.deepEqual(withCellChanges(distinct.at(-1) ?? [], step.edit, "before"), distinct.at(-2), `seed ${baseSeed}`);
    });
  });

  it("a new edit after an undo leaves nothing to redo", () => {
    const random = seededRandom(baseSeed);
    Array.from({ length: GENERATED_RUNS }).forEach(() => {
      const { history } = recordedRun(random);
      const step = undoStep(history);
      if (!step) return;
      assert.equal(redoStep(withEdit(step.history, edit(1))), null, `seed ${baseSeed}`);
    });
  });
});
