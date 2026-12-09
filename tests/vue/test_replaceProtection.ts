// Replace on a protected sheet: a locked cell is left as it is and counted, an unlocked one is replaced
// as on an unprotected sheet. Generated sheets check this cell by cell against the unprotected replace.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { replacedInSheet } from "../../src/vue/replaceCells.ts";
import { ANY_CASE_ANYWHERE } from "../../src/vue/findCells.ts";
import { mayEditCell } from "../../src/core/editableCell.ts";
import { protectionOf } from "../../src/core/sheetProtection.ts";
import type { SpreadsheetSheet, StorableCell } from "../../src/core/types.ts";
import { pick, seededRandom, type Random } from "../engine/seededRandom.ts";

const SEED = 1106;
const CASES = 200;
const SIZE = 4;
const WHOLE_SHEET_CHANCE = 0.2;
const SINGLE_CELL_CHANCE = 0.5;
const MOST_RANGES = 3;
const LETTERS = ["A", "B", "C", "D"];
const TEXTS: readonly StorableCell[] = ["ab", "b", "a)", { v: "=SUM(A1)" }, { v: '=A1&"a"' }, 1, null];

const places = Array.from({ length: SIZE * SIZE }, (_, index) => ({ row: Math.floor(index / SIZE), col: index % SIZE }));

const rangeOf = (random: Random): string => {
  const from = `${pick(random, LETTERS)}${1 + Math.floor(random() * SIZE)}`;
  return random() < SINGLE_CELL_CHANCE ? from : `${from}:${pick(random, LETTERS)}${1 + Math.floor(random() * SIZE)}`;
};

const sheetOf = (random: Random, protection: unknown): SpreadsheetSheet => ({
  name: "S",
  data: Array.from({ length: SIZE }, () => Array.from({ length: SIZE }, () => pick(random, TEXTS))),
  protection,
});

const protectionFor = (random: Random): unknown =>
  random() < WHOLE_SHEET_CHANCE ? true : { unlocked: Array.from({ length: Math.floor(random() * MOST_RANGES) }, () => rangeOf(random)) };

const replaceEverywhere = (sheet: SpreadsheetSheet) => replacedInSheet([sheet], 0, places, "a", "", ANY_CASE_ANYWHERE);

describe("replacedInSheet on a protected sheet", () => {
  it("leaves a locked cell as written and counts it, and replaces an unlocked one", () => {
    const sheet: SpreadsheetSheet = { name: "S", data: [["a1", "a2"]], protection: { unlocked: ["B1"] } };
    const done = replacedInSheet([sheet], 0, places.slice(0, 2), "a", "c", ANY_CASE_ANYWHERE);
    assert.deepEqual(done.sheets[0]?.data, [["a1", "c2"]]);
    assert.deepEqual({ replaced: done.replaced, refused: done.refused, locked: done.locked }, { replaced: 1, refused: 0, locked: 1 });
  });

  it("does not count a locked cell the replace would not change", () => {
    const sheet: SpreadsheetSheet = { name: "S", data: [["b", "a"]], protection: true };
    assert.equal(replacedInSheet([sheet], 0, places.slice(0, 2), "a", "a", ANY_CASE_ANYWHERE).locked, 0);
  });

  it("matches the unprotected replace on unlocked cells and the sheet as written on locked ones", () => {
    const random = seededRandom(SEED);
    Array.from({ length: CASES }, () => sheetOf(random, protectionFor(random))).forEach((sheet) => {
      const open = replaceEverywhere({ ...sheet, protection: undefined });
      const guarded = replaceEverywhere(sheet);
      const protection = protectionOf(sheet);
      const changedLocked = places.filter(
        ({ row, col }) => !mayEditCell(protection, row, col) && JSON.stringify(open.sheets[0]?.data[row]?.[col]) !== JSON.stringify(sheet.data[row]?.[col]),
      );
      places.forEach(({ row, col }) => {
        const expected = mayEditCell(protection, row, col) ? open.sheets[0]?.data[row]?.[col] : sheet.data[row]?.[col];
        assert.deepEqual(guarded.sheets[0]?.data[row]?.[col], expected, `seed ${SEED}: ${JSON.stringify(sheet)} at ${row},${col}`);
      });
      assert.ok(guarded.locked >= changedLocked.length, `seed ${SEED}: ${JSON.stringify(sheet)}`);
      assert.equal(guarded.replaced + guarded.refused + guarded.locked, open.replaced + open.refused, `seed ${SEED}: ${JSON.stringify(sheet)}`);
    });
  });
});
