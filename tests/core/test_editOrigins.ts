// Where a cell of an edited sheet stood before the edits: the inserted and deleted rows and columns
// unwound, checked by hand and against movedPlace, which moves cells forward. The generated run prints
// its seed; rerun one with EDIT_ORIGINS_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { placeBefore, unchangedOrigins, type SheetOrigin } from "../../src/core/editOrigins.js";
import { movedPlace } from "../../src/core/axisEditTracking.js";
import type { SheetAxisChange } from "../../src/engine/referenceShift.js";
import { pick, seededRandom, type Random } from "../engine/seededRandom.js";

const change = (axis: "row" | "column", kind: "insert" | "delete", at: number, count: number): SheetAxisChange => ({ sheet: "S", axis, kind, at, count });

const origin = (...axisChanges: SheetAxisChange[]): SheetOrigin => ({ before: 0, axisChanges });

describe("placeBefore", () => {
  it("gives a cell of a sheet the edits left alone its own place", () => {
    assert.deepEqual(placeBefore(origin(), { row: 4, col: 2 }), { row: 4, col: 2 });
    assert.deepEqual(unchangedOrigins(2), [
      { before: 0, axisChanges: [] },
      { before: 1, axisChanges: [] },
    ]);
    assert.deepEqual(unchangedOrigins(0), []);
  });

  it("moves a cell below inserted rows back up, and finds none for a cell in them", () => {
    const inserted = origin(change("row", "insert", 3, 2));
    assert.deepEqual(placeBefore(inserted, { row: 1, col: 0 }), { row: 1, col: 0 });
    assert.equal(placeBefore(inserted, { row: 2, col: 0 }), null);
    assert.equal(placeBefore(inserted, { row: 3, col: 0 }), null);
    assert.deepEqual(placeBefore(inserted, { row: 4, col: 0 }), { row: 2, col: 0 });
  });

  it("moves a cell at or past deleted columns back right", () => {
    const deleted = origin(change("column", "delete", 2, 3));
    assert.deepEqual(placeBefore(deleted, { row: 0, col: 0 }), { row: 0, col: 0 });
    assert.deepEqual(placeBefore(deleted, { row: 0, col: 1 }), { row: 0, col: 4 });
    assert.deepEqual(placeBefore(deleted, { row: 7, col: 5 }), { row: 7, col: 8 });
  });

  it("unwinds the changes last first, and keeps the other axis", () => {
    const both = origin(change("row", "delete", 1, 1), change("column", "insert", 1, 1), change("row", "insert", 1, 1));
    assert.deepEqual(placeBefore(both, { row: 1, col: 1 }), { row: 1, col: 0 });
    assert.equal(placeBefore(both, { row: 0, col: 3 }), null, "in the row inserted last");
    assert.equal(placeBefore(both, { row: 3, col: 0 }), null, "in the column inserted");
  });

  it("finds no place for a cell of a sheet the edits added", () => {
    assert.equal(placeBefore({ before: null, axisChanges: [] }, { row: 0, col: 0 }), null);
  });

  it("keeps the fields of the place it is given", () => {
    assert.deepEqual(placeBefore(origin(change("row", "delete", 1, 1)), { sheet: 3, row: 0, col: 0 }), { sheet: 3, row: 1, col: 0 });
  });
});

const SEED = Number(process.env["EDIT_ORIGINS_SEED"] ?? Date.now() % 1_000_000);
const CASES = 500;
const SPAN = 8;
const MOST_CHANGES = 4;
const MOST_COUNT = 3;

const index = (random: Random, size: number): number => Math.floor(random() * size);

const randomChange = (random: Random): SheetAxisChange =>
  change(pick(random, ["row", "column"] as const), pick(random, ["insert", "delete"] as const), index(random, SPAN) + 1, index(random, MOST_COUNT) + 1);

/** Where a cell before the changes ends up, moved forward one change at a time; null when a delete takes it. */
const forward = (changes: SheetAxisChange[], place: { row: number; col: number }): { row: number; col: number } | null =>
  changes.reduce<{ row: number; col: number } | null>((at, each) => (at === null ? null : movedPlace(at, each)), place);

const grid = (): { row: number; col: number }[] => Array.from({ length: SPAN * SPAN }, (_, k) => ({ row: Math.floor(k / SPAN), col: k % SPAN }));

describe(`placeBefore against movedPlace (seed ${SEED})`, () => {
  it(`is movedPlace undone, and finds no place exactly where no cell moved to, over ${CASES} generated change lists`, () => {
    console.log(`EDIT_ORIGINS_SEED=${SEED}`);
    const random = seededRandom(SEED);
    Array.from({ length: CASES }, (_, k) => k).forEach((caseIndex) => {
      const changes = Array.from({ length: index(random, MOST_CHANGES) + 1 }, () => randomChange(random));
      const context = `case ${caseIndex} (seed ${SEED}): ${JSON.stringify(changes)}`;
      const arrivals = new Map<string, { row: number; col: number }>();
      grid().forEach((start) => {
        const end = forward(changes, start);
        if (end === null) return;
        arrivals.set(`${end.row}:${end.col}`, start);
        assert.deepEqual(placeBefore(origin(...changes), end), start, `${context}: ${JSON.stringify(start)} -> ${JSON.stringify(end)}`);
      });
      grid().forEach((end) => {
        const start = placeBefore(origin(...changes), end);
        const reachable = start === null || (start.row < SPAN && start.col < SPAN);
        if (reachable) assert.deepEqual(start, arrivals.get(`${end.row}:${end.col}`) ?? null, `${context}: back from ${JSON.stringify(end)}`);
      });
    });
  });
});
