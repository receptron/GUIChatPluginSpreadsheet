// The sort op's custom-order and colour levels: the rank rule (sortRank.ts) in both directions, the "by" fields
// read and refused (sortRequest.ts), and the op through applyWorkbookEdits. The equality the order rests on is
// checked against the engine's own comparison over generated values; the run prints its seed, rerun one with
// SORT_RANK_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { colourRank, orderRank } from "../../src/core/sortRank.ts";
import { sortKeysOf } from "../../src/core/sortRequest.ts";
import { applyWorkbookEdits } from "../../src/core/workbookEdits.ts";
import { readEdits } from "../../src/core/editRequests.ts";
import { cellIdentity } from "../../src/engine/functions/array-functions-math.ts";
import { compareCellValues } from "../../src/engine/textComparison.ts";
import { NA_ERROR } from "../../src/engine/spreadsheet-errors.ts";
import { isRecord } from "../../src/engine/guards.ts";
import type { CellValue } from "../../src/engine/types.ts";
import type { CellStyle } from "../../src/core/cellStyle.ts";
import type { SpreadsheetSheet, StorableCell } from "../../src/core/types.ts";
import { forTrials, pick, type Random } from "../engine/seededRandom.ts";

describe("orderRank", () => {
  const listed = ["High", "Medium", "Low"];

  it("ranks a listed value by its place, text without regard to case, and anything else after the list", () => {
    const rank = orderRank(listed, false);
    assert.deepEqual(["low", "HIGH", "Medium", "none", "", 3, true, NA_ERROR].map(rank), [2, 0, 1, 3, 3, 3, 3, 3]);
  });

  it("runs the list backwards when descending, still putting the rest after it", () => {
    const rank = orderRank(listed, true);
    assert.deepEqual(["low", "high", "medium", "other"].map(rank), [0, 2, 1, 3]);
  });

  it("keeps a repeated entry at its first place, in either direction", () => {
    assert.deepEqual(["a", "b"].map(orderRank(["A", "b", "a"], false)), [0, 1]);
    assert.deepEqual(["a", "b"].map(orderRank(["A", "b", "a"], true)), [2, 1]);
  });

  it("tells a number from its text and a logical value from a number", () => {
    const rank = orderRank([1, "2", true], false);
    assert.deepEqual([1, "1", 2, "2", true, "TRUE", 0, false].map(rank), [0, 3, 3, 1, 2, 3, 3, 3]);
  });
});

describe("colourRank", () => {
  it("puts a cell whose own fill is the colour first, whichever way the colour is written, and the rest after", () => {
    const rank = colourRank({ fill: "yellow" }, false);
    const styles: (CellStyle | null)[] = [{ fill: "#ffff00" }, { fill: "yellow" }, { fill: "#ff0000" }, { color: "#ffff00" }, {}, null];
    assert.deepEqual(styles.map(rank), [0, 0, 1, 1, 1, 1]);
  });

  it("puts them last when descending, and reads the text colour for a color level", () => {
    const rank = colourRank({ color: "#ff0000" }, true);
    const styles: (CellStyle | null)[] = [{ color: "red" }, { fill: "#ff0000" }, null];
    assert.deepEqual(styles.map(rank), [1, 0, 0]);
  });

  it("matches no cell without a colour, not even to black or white", () => {
    assert.deepEqual([{}, null, { bold: true }].map(colourRank({ color: "black" }, false)), [1, 1, 1]);
    assert.deepEqual([{}, null].map(colourRank({ fill: "white" }, false)), [1, 1]);
  });
});

describe("the by fields for an order or a colour", () => {
  it("reads an order, a fill and a color, each colour as a style reads it", () => {
    assert.deepEqual(
      sortKeysOf([
        { column: "C", order: ["High", 2, false] },
        { column: "a", fill: "#FF0", descending: true },
        { column: "B", color: "Red" },
      ]),
      [
        { column: 2, descending: false, rank: { order: ["High", 2, false] } },
        { column: 0, descending: true, rank: { fill: "#ffff00" } },
        { column: 1, descending: false, rank: { color: "red" } },
      ],
    );
  });

  it("refuses an order that is no list, an empty one, or one holding something other than a value", () => {
    assert.match(String(sortKeysOf([{ column: "C", order: "High" }])), /entry 1 of "by": "order" is the text "High", not a list of values/);
    assert.match(String(sortKeysOf([{ column: "C", order: {} }])), /"order" is an object, not a list of values/);
    assert.match(String(sortKeysOf([{ column: "C", order: [] }])), /"order" is an empty list/);
    assert.match(String(sortKeysOf([{ column: "C", order: ["a", null] }])), /entry 2 of "order" is null, not a text, number or true or false/);
    assert.match(String(sortKeysOf([{ column: "C", order: [["a"]] }])), /entry 1 of "order" is a list/);
    assert.match(String(sortKeysOf([{ column: "C", order: [Number.NaN] }])), /entry 1 of "order" is the number NaN/);
  });

  it("refuses a colour it cannot read, and two forms on one level", () => {
    assert.match(String(sortKeysOf([{ column: "C", fill: "#ffff0" }])), /"fill" is the text "#ffff0", not a colour such as/);
    assert.match(String(sortKeysOf([{ column: "C", color: null }])), /"color" is null, not a colour/);
    assert.match(String(sortKeysOf([{ column: "C", fill: 3 }])), /"fill" is the number 3, not a colour/);
    assert.match(String(sortKeysOf([{ column: "C", order: ["a"], fill: "red" }])), /"order" and "fill" cannot be given together/);
    assert.match(String(sortKeysOf([{ column: "C", fill: "red", color: "red" }])), /"fill" and "color" cannot be given together/);
    assert.match(String(sortKeysOf([{ column: "C", colour: "red" }])), /colour/);
  });
});

const valueOf = (cell: StorableCell | undefined): unknown => (isRecord(cell) ? cell["v"] : cell);

/** The edit's changes and the first column of the sheet it leaves, read from the tool call's raw entries. */
function sorted(sheet: SpreadsheetSheet, by: unknown[]): { ids: unknown[]; changes: string[] } {
  const read = readEdits([{ op: "sort", range: `Data!A2:C${sheet.data.length}`, by }]);
  assert.deepEqual(read.problems, []);
  const outcome = applyWorkbookEdits([sheet], read.requests);
  if (!outcome.ok) throw new Error(outcome.problems.join("; "));
  return { ids: outcome.sheets[0]?.data.slice(1).map((row) => valueOf(row[0])) ?? [], changes: outcome.changes };
}

const yellow = { fill: "#ffff00" };
const tasks = (): SpreadsheetSheet => ({
  name: "Data",
  data: [
    ["Id", "Priority", "Due"],
    [1, "low", 5],
    [2, { v: "HIGH", s: yellow }, 9],
    [3, "Other", 1],
    [4, null, 2],
    [5, "medium", 7],
    [6, { v: "high", s: { color: "red" } }, 3],
    [7, { v: null, s: yellow }, 4],
    [8, "Another", 8],
  ],
});

describe("the sort op by an order or a colour", () => {
  it("puts the listed values first in the list's order, the rest after in value order, a blank last", () => {
    const { ids, changes } = sorted(tasks(), [{ column: "B", order: ["High", "Medium", "Low"] }]);
    assert.deepEqual(ids, [2, 6, 5, 1, 8, 3, 4, 7]);
    assert.deepEqual(changes, ["sorted Data!A2:C9 by B in a custom order"]);
  });

  it("runs the list backwards when descending, the rest after it descending, a blank still last", () => {
    const { ids, changes } = sorted(tasks(), [{ column: "B", order: ["High", "Medium", "Low"], descending: true }]);
    assert.deepEqual(ids, [1, 5, 2, 6, 3, 8, 4, 7]);
    assert.deepEqual(changes, ["sorted Data!A2:C9 by B in a custom order, reversed"]);
  });

  it("keeps a blank cell last even when the list names empty text, which a formula's empty answer matches", () => {
    const sheet: SpreadsheetSheet = {
      name: "Data",
      data: [
        ["Id", "Key", "C"],
        [1, null, 0],
        [2, "x", 0],
        [3, '=""', 0],
        [4, "y", 0],
      ],
    };
    assert.deepEqual(sorted(sheet, [{ column: "B", order: ["", "x"] }]).ids, [3, 2, 4, 1]);
    assert.deepEqual(sorted(sheet, [{ column: "B", order: ["", "x"], descending: true }]).ids, [2, 3, 4, 1]);
  });

  it("breaks the order's ties by the next level", () => {
    const { ids } = sorted(tasks(), [{ column: "B", order: ["high"] }, { column: "C" }]);
    assert.deepEqual(ids, [6, 2, 8, 1, 5, 3, 4, 7]);
  });

  it("puts the cells of a fill on top, a blank one too, keeping the rest in order; at the bottom when descending", () => {
    assert.deepEqual(sorted(tasks(), [{ column: "B", fill: "yellow" }]).ids, [2, 7, 1, 3, 4, 5, 6, 8]);
    const bottom = sorted(tasks(), [{ column: "B", fill: "yellow", descending: true }]);
    assert.deepEqual(bottom.ids, [1, 3, 4, 5, 6, 8, 2, 7]);
    assert.deepEqual(bottom.changes, ["sorted Data!A2:C9 by B with fill #ffff00 at the bottom"]);
  });

  it("sorts by text colour, then by a later level", () => {
    const { ids, changes } = sorted(tasks(), [
      { column: "B", color: "#F00" },
      { column: "C", descending: true },
    ]);
    assert.deepEqual(ids, [6, 2, 8, 5, 1, 7, 4, 3]);
    assert.deepEqual(changes, ["sorted Data!A2:C9 by B with text colour #ff0000 on top, then C descending"]);
  });

  it("does not read a conditional format's colour, only the cell's own style", () => {
    const sheet = { ...tasks(), conditionalFormats: [{ range: "B2:B9", type: "formula", formula: "=TRUE", style: { fill: "#ffff00" } }] };
    assert.deepEqual(sorted(sheet, [{ column: "B", fill: "yellow" }]).ids, [2, 7, 1, 3, 4, 5, 6, 8]);
  });
});

// The property the order's matching rests on: two values share cellIdentity exactly when SORTBY's comparison finds
// them equal, so a listed value matches what SORTBY would sort beside it. An error has an identity of its own and
// an order lists no errors, so errors are left out.

const TRIALS = 400;
const SEED = Number(process.env["SORT_RANK_SEED"] ?? Date.now() % 1_000_000);

const randomValue = (random: Random): CellValue =>
  pick<() => CellValue>(random, [
    () => Math.floor(random() * 5) - 2,
    () => pick(random, [0.5, -0, 1e-300, 2 ** 53]),
    () => pick(random, ["apple", "Apple", "APPLE", "b", "B", "1", "TRUE", "", " ", "ß", "SS", "ｂ", "あ", "ア", "é", "É", "ǅ", "İ", "i"]),
    () => random() < 0.5,
  ])();

describe(`cellIdentity against compareCellValues (seed ${SEED})`, () => {
  it(`agrees on equality over ${TRIALS} generated pairs`, () => {
    console.log(`SORT_RANK_SEED=${SEED}`);
    forTrials(SEED, TRIALS, (random) => {
      const [left, right] = [randomValue(random), randomValue(random)];
      assert.equal(cellIdentity(left) === cellIdentity(right), compareCellValues(left, right) === 0, JSON.stringify([left, right]));
    });
  });
});
