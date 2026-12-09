// Inserting or deleting rows or columns on a protected sheet: refused unless the protection allows the
// action, a delete refused while a deleted cell is locked, and unlocked ranges following the cells. The rule
// is checked against a cell-by-cell model over generated sheets, and through both ways a change is asked
// for: the edit ops (workbookEdits.ts) and the heading menu's call (withAxisChange, as useSheetTabs.ts makes it).

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { axisChangeRefusal } from "../../src/core/protectedAxisChange.js";
import { withAxisChange } from "../../src/core/axisEdit.js";
import { mayEditCell } from "../../src/core/editableCell.js";
import { protectionOf, readSheetProtection, PROTECTED_ACTIONS } from "../../src/core/sheetProtection.js";
import type { SheetAxisChange } from "../../src/engine/referenceShift.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";
import { editCallsOn } from "./editCalls.js";
import { pick, seededRandom, type Random } from "../engine/seededRandom.js";

const SEED = 1106;
const CASES = 300;
const ROWS = 4;
const COLS = 3;
const LETTERS = ["A", "B", "C"];
const SINGLE_CELL_CHANCE = 0.4;
const MOST_RANGES = 3;
const MOST_COUNT = 3;

const grid = (): SpreadsheetSheet["data"] => Array.from({ length: ROWS }, (_, r) => Array.from({ length: COLS }, (_, c) => r * COLS + c));
const sheetWith = (protection: unknown): SpreadsheetSheet => ({ name: "S", data: grid(), protection });
const change = (axis: SheetAxisChange["axis"], kind: SheetAxisChange["kind"], at: number, count = 1): SheetAxisChange => ({
  sheet: "S",
  axis,
  kind,
  at,
  count,
});

describe("axisChangeRefusal", () => {
  it("lets any change through on an unprotected sheet", () => {
    assert.equal(axisChangeRefusal({ name: "S", data: grid() }, change("row", "delete", 1)), null);
    assert.equal(axisChangeRefusal(sheetWith(false), change("column", "insert", 1)), null);
  });

  it("refuses every insert and delete on a protected sheet that allows none, naming the option", () => {
    [true, { unlocked: ["A1:C4"] }, { unlocked: [], allow: [] }].forEach((protection) =>
      (["row", "column"] as const).forEach((axis) =>
        (["insert", "delete"] as const).forEach((kind) =>
          assert.match(String(axisChangeRefusal(sheetWith(protection), change(axis, kind, 1))), /protected and does not allow/),
        ),
      ),
    );
    assert.match(String(axisChangeRefusal(sheetWith(true), change("row", "insert", 2))), /"insertRows" in its protection's "allow"/);
  });

  it("allows only the actions listed: an allowed insert passes, the others stay refused", () => {
    const sheet = sheetWith({ allow: ["insertRows"] });
    assert.equal(axisChangeRefusal(sheet, change("row", "insert", 2, 3)), null);
    assert.notEqual(axisChangeRefusal(sheet, change("column", "insert", 2)), null);
    assert.notEqual(axisChangeRefusal(sheet, change("row", "delete", 2)), null);
  });

  it("refuses an allowed delete while a deleted cell of the grid is locked, and passes it when all are unlocked", () => {
    const sheet = sheetWith({ unlocked: ["A2:C3", "B4"], allow: ["deleteRows", "deleteColumns"] });
    assert.equal(axisChangeRefusal(sheet, change("row", "delete", 2, 2)), null);
    assert.match(String(axisChangeRefusal(sheet, change("row", "delete", 3, 2))), /hold locked cells/);
    assert.match(String(axisChangeRefusal(sheet, change("column", "delete", 2))), /hold locked cells/);
    assert.equal(axisChangeRefusal(sheet, change("row", "delete", 9)), null, "rows past the grid hold nothing");
  });

  it("matches a cell-by-cell model over generated sheets, allowances and changes", () => {
    const random = seededRandom(SEED);
    Array.from({ length: CASES }, () => ({ protection: protectionFor(random), asked: changeFor(random) })).forEach(({ protection, asked }) => {
      const sheet = sheetWith(protection);
      assert.equal(axisChangeRefusal(sheet, asked) === null, modelAllows(sheet, asked), `seed ${SEED}: ${JSON.stringify({ protection, asked })}`);
    });
  });
});

const rangeOf = (random: Random): string => {
  const from = `${pick(random, LETTERS)}${1 + Math.floor(random() * ROWS)}`;
  return random() < SINGLE_CELL_CHANCE ? from : `${from}:${pick(random, LETTERS)}${1 + Math.floor(random() * ROWS)}`;
};

const protectionFor = (random: Random): unknown => ({
  unlocked: Array.from({ length: Math.floor(random() * MOST_RANGES) }, () => rangeOf(random)),
  allow: PROTECTED_ACTIONS.filter(() => random() < SINGLE_CELL_CHANCE),
});

const changeFor = (random: Random): SheetAxisChange =>
  change(
    pick(random, ["row", "column"] as const),
    pick(random, ["insert", "delete"] as const),
    1 + Math.floor(random() * ROWS),
    1 + Math.floor(random() * MOST_COUNT),
  );

/** The rule written cell by cell: the action listed, and for a delete every grid cell in the block editable. */
function modelAllows(sheet: SpreadsheetSheet, asked: SheetAxisChange): boolean {
  const name = `${asked.kind}${asked.axis === "row" ? "Rows" : "Columns"}`;
  const listed = JSON.stringify(sheet.protection).includes(`"${name}"`);
  if (!listed) return false;
  if (asked.kind === "insert") return true;
  const protection = protectionOf(sheet);
  const cells = Array.from({ length: ROWS * COLS }, (_, index) => ({ row: Math.floor(index / COLS), col: index % COLS }));
  const deleted = cells.filter(({ row, col }) => {
    const index = asked.axis === "row" ? row : col;
    return index >= asked.at - 1 && index < asked.at - 1 + asked.count;
  });
  return deleted.every(({ row, col }) => mayEditCell(protection, row, col));
}

describe("unlocked ranges follow an allowed insert or delete", () => {
  const allowing = (unlocked: string[]): SpreadsheetSheet[] => [
    { name: "S", data: grid(), protection: { unlocked, allow: [...PROTECTED_ACTIONS] } },
    { name: "Other", data: [[1]], protection: { unlocked: ["A1:A3"] } },
  ];
  const unlockedAfter = (sheets: SpreadsheetSheet[], asked: SheetAxisChange): unknown => {
    const after = withAxisChange(sheets, asked);
    assert.ok(Array.isArray(after), String(after));
    return after.map((sheet) => sheet.protection);
  };

  it("grows a range a row is inserted into, and moves one below it", () => {
    assert.deepEqual(unlockedAfter(allowing(["B1:B3", "C4"]), change("row", "insert", 2)), [
      { unlocked: ["B1:B4", "C5"], allow: [...PROTECTED_ACTIONS] },
      { unlocked: ["A1:A3"] },
    ]);
  });

  it("shrinks a range a deleted column ran through, and drops one whose cells are all deleted", () => {
    assert.deepEqual(unlockedAfter(allowing(["A1:C4", "B2"]), change("column", "delete", 2)), [
      { unlocked: ["A1:B4"], allow: [...PROTECTED_ACTIONS] },
      { unlocked: ["A1:A3"] },
    ]);
  });

  it("leaves `true`, and a protection without unlocked ranges, as written", () => {
    const sheets: SpreadsheetSheet[] = [{ name: "S", data: grid(), protection: { allow: ["insertRows"] } }];
    assert.deepEqual(unlockedAfter(sheets, change("row", "insert", 1)), [{ allow: ["insertRows"] }]);
  });
});

describe("both ways a change is asked for respect the protection", () => {
  const protectedBook = (): SpreadsheetSheet[] => [{ name: "S", data: grid(), protection: { unlocked: ["A1:C2"] } }];
  const { applied, refused } = editCallsOn(protectedBook);

  it("refuses the edit ops on a protected sheet, and applies them once allowed", () => {
    assert.match(refused([{ op: "insertRows", range: "S!2" }]).join(), /protected and does not allow inserting rows/);
    assert.match(refused([{ op: "deleteColumns", range: "S!B" }]).join(), /protected and does not allow deleting columns/);
    const allowed: SpreadsheetSheet[] = [{ name: "S", data: grid(), protection: { unlocked: ["A1:C2"], allow: ["deleteRows"] } }];
    assert.deepEqual(applied([{ op: "deleteRows", range: "S!1" }], allowed).sheets[0]?.protection, { unlocked: ["A1:C1"], allow: ["deleteRows"] });
    assert.match(refused([{ op: "deleteRows", range: "S!3" }], allowed).join(), /hold locked cells/);
  });

  it("refuses the heading menu's change, which goes through withAxisChange, with a reason to show", () => {
    assert.match(String(withAxisChange(protectedBook(), change("row", "delete", 1))), /protected and does not allow deleting rows/);
    assert.ok(Array.isArray(withAxisChange([{ name: "S", data: grid() }], change("row", "delete", 1))));
  });
});

describe("reading allow", () => {
  it("names an entry that is no action, or an allow that is no list, and allows nothing by it", () => {
    assert.deepEqual(readSheetProtection({ allow: ["insertRows"] }, ROWS).problems, []);
    assert.match(readSheetProtection({ allow: ["insertRow"] }, ROWS).problems.join(), /allow "insertRow" is not one of insertRows/);
    assert.match(readSheetProtection({ allow: "insertRows" }, ROWS).problems.join(), /is not a list/);
    assert.notEqual(axisChangeRefusal(sheetWith({ allow: "insertRows" }), change("row", "insert", 1)), null);
  });
});
