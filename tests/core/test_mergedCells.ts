// Merged cells (#1102): the blocks a sheet's `merges` makes, covered cells emptied as Excel keeps only a
// block's top-left value (https://support.microsoft.com/en-us/office/merge-and-unmerge-cells-5cbd15d5-9375-4540-907f-c673a93fcedf),
// formulas reading a covered cell as blank, and the reply naming what was refused or dropped.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { ToolContext } from "gui-chat-protocol";
import {
  isCovered,
  mergedCellsNote,
  readMerges,
  shiftedBlock,
  spansRows,
  withMergesApplied,
  withMergesShifted,
  withWorkbookMerges,
  blockText,
  type MergeBlock,
  type ReadMerges,
} from "../../src/core/mergedCells.ts";
import { withAxisChange } from "../../src/core/axisEdit.ts";
import type { SheetAxisChange } from "../../src/engine/referenceShift.ts";
import { pick, seededRandom } from "../engine/seededRandom.ts";
import { calculatedWorkbook } from "../../src/core/workbookCells.ts";
import { executeSpreadsheet } from "../../src/core/plugin.ts";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.ts";
import type { SpreadsheetSheet } from "../../src/core/types.ts";

const overlap = (a: MergeBlock, b: MergeBlock): boolean => a.top <= b.bottom && b.top <= a.bottom && a.left <= b.right && b.left <= a.right;

describe("readMerges", () => {
  it("reads A1 ranges in either order and case as blocks", () => {
    assert.deepEqual(readMerges(["A1:C1", "b3:a2", " D5:D9 "]), {
      blocks: [
        { top: 0, left: 0, bottom: 0, right: 2 },
        { top: 1, left: 0, bottom: 2, right: 1 },
        { top: 4, left: 3, bottom: 8, right: 3 },
      ],
      problems: [],
    });
    assert.deepEqual(readMerges(undefined), { blocks: [], problems: [] });
    assert.deepEqual(readMerges([]), { blocks: [], problems: [] });
  });

  it("refuses what makes no block, and a block overlapping an earlier one", () => {
    assert.deepEqual(readMerges(["A1:A1", "A1", "Sheet1!A1:B2", 7, null, "A1:XFE1", "A1:A1048577", "C1:D2", "D2:E3", "A0:B1"]).problems, [
      '"A1:A1" is one cell',
      '"A1" is not a range such as A1:C1',
      '"Sheet1!A1:B2" is not a range such as A1:C1',
      "7 is not a range such as A1:C1",
      "null is not a range such as A1:C1",
      '"A1:XFE1" is not on Excel\'s grid (rows 1 to 1048576, columns A to XFD)',
      '"A1:A1048577" is not on Excel\'s grid (rows 1 to 1048576, columns A to XFD)',
      '"D2:E3" overlaps C1:D2',
      '"A0:B1" is not a range such as A1:C1',
    ]);
    assert.deepEqual(readMerges("A1:B2"), { blocks: [], problems: ['merges is not a list of ranges such as ["A1:C1"]'] });
    assert.deepEqual(readMerges({}).blocks, []);
  });

  it("knows a covered cell and a block across rows", () => {
    const { blocks } = readMerges(["B2:C3"]);
    assert.equal(isCovered(blocks, 1, 1), false);
    assert.equal(isCovered(blocks, 1, 2), true);
    assert.equal(isCovered(blocks, 2, 1), true);
    assert.equal(isCovered(blocks, 3, 1), false);
    assert.equal(spansRows(blocks), true);
    assert.equal(spansRows(readMerges(["A1:D1"]).blocks), false);
  });

  const LIST_SEED = Number(process.env["MERGES_SEED"] ?? Math.floor(Math.random() * 1_000_000));
  const LISTS = 1500;
  const LONGEST_LIST = 9;
  const ROWS_DRAWN = 5;
  const listRandom = seededRandom(LIST_SEED);
  const column = (): string => pick(listRandom, ["A", "B", "C", "D", "E"]);
  const row = (): number => 1 + Math.floor(listRandom() * ROWS_DRAWN);
  const entry = (): unknown =>
    pick(listRandom, [() => `${column()}${row()}:${column()}${row()}`, () => "A1", () => "A1:A1048577", () => 7, () => null, () => ({})])();

  it(`reads a list as each entry alone, kept in order unless it overlaps a block kept before it (MERGES_SEED=${LIST_SEED})`, () => {
    Array.from({ length: LISTS }).forEach(() => {
      const list: unknown[] = Array.from({ length: Math.floor(listRandom() * LONGEST_LIST) }, entry);
      const expected: ReadMerges = { blocks: [], problems: [] };
      list.forEach((written) => {
        const alone = readMerges([written]);
        const [block] = alone.blocks;
        const earlier = block === undefined ? undefined : expected.blocks.find((kept) => overlap(kept, block));
        if (block === undefined) expected.problems.push(...alone.problems);
        else if (earlier === undefined) expected.blocks.push(block);
        else expected.problems.push(`${JSON.stringify(written)} overlaps ${blockText(earlier)}`);
      });
      assert.deepEqual(readMerges(list), expected, `MERGES_SEED=${LIST_SEED} ${JSON.stringify(list)}`);
    });
  });
});

describe("withMergesApplied", () => {
  it("empties each covered cell holding a value, keeping its format and style, and writes the merges back as A1 ranges", () => {
    const sheet: SpreadsheetSheet = {
      name: "S",
      data: [
        [{ v: "Title" }, { v: "gone", f: "0.0", s: { bold: true } }, 5, null],
        [1, { v: "" }, 3],
      ],
      merges: ["c1:a1", "A1:A2", "B2:B3"],
    };
    const applied = withMergesApplied(sheet);
    assert.deepEqual(applied.sheet.data, [
      [{ v: "Title" }, { f: "0.0", s: { bold: true } }, null, null],
      [1, { v: "" }, 3],
    ]);
    assert.deepEqual(applied.sheet.merges, ["A1:C1", "B2:B3"]);
    assert.deepEqual(applied.dropped, ["B1", "C1"]);
    assert.deepEqual(applied.problems, ['"A1:A2" overlaps A1:C1']);
  });

  it("leaves a sheet without merges as it is", () => {
    const sheet: SpreadsheetSheet = { name: "S", data: [[1, 2]] };
    assert.equal(withMergesApplied(sheet).sheet, sheet);
  });
});

describe("a covered cell reads as blank", () => {
  it("in formulas once merges are applied", () => {
    const { sheets } = withWorkbookMerges([
      {
        name: "S",
        data: [
          ["Title", "x", "y"],
          ["=COUNTA(A1:C1)", "=ISBLANK(B1)", '=C1=""'],
        ],
        merges: ["A1:C1"],
      },
    ]);
    assert.deepEqual(calculatedWorkbook(sheets, NO_CUSTOM_FUNCTIONS).calculated[0]?.[1], [1, true, true]);
  });
});

describe("the reply", () => {
  it("names the merges refused and the covered values dropped, and nothing when all is well", async () => {
    const context: ToolContext = {};
    const reply = await executeSpreadsheet(context, { title: "t", sheets: [{ name: "Report", data: [["T", "x"]], merges: ["A1:B1", "A1"] }] });
    assert.match(reply.message, /Sheet "Report": these merges were not made: "A1" is not a range such as A1:C1\./);
    assert.match(reply.message, /Sheet "Report": these covered cells' values were dropped, as a merged block keeps only its top-left cell's value: B1\./);
    const data = reply.data?.sheets;
    assert.ok(Array.isArray(data));
    assert.deepEqual(data[0]?.data, [["T", null]]);
    const clean = await executeSpreadsheet(context, { title: "t", sheets: [{ name: "Report", data: [["T"]], merges: ["A1:B1"] }] });
    assert.doesNotMatch(clean.message, /merge/i);
  });

  it("lists at most ten covered cells of a sheet", () => {
    const dropped = Array.from({ length: 12 }, (_, index) => `A${index + 2}`);
    assert.match(mergedCellsNote([{ sheet: "S", dropped, problems: [] }]), /A11, and 2 more\.$/);
  });
});

const axisChange = (axis: SheetAxisChange["axis"], kind: SheetAxisChange["kind"], at: number, count: number): SheetAxisChange => ({
  sheet: "S",
  axis,
  kind,
  at,
  count,
});

/** Where each cell of `block` lands after `change`, cell by cell; the deleted ones are gone. */
function landedCells(block: MergeBlock, change: SheetAxisChange): { row: number; col: number }[] {
  const moved = (position: number): number | null => {
    const first = change.at - 1;
    if (position < first) return position;
    if (change.kind === "insert") return position + change.count;
    return position < first + change.count ? null : position - change.count;
  };
  const rows = Array.from({ length: block.bottom - block.top + 1 }, (_, offset) => block.top + offset);
  const cols = Array.from({ length: block.right - block.left + 1 }, (_, offset) => block.left + offset);
  return rows.flatMap((row) =>
    cols.flatMap((col) => {
      const [landedRow, landedCol] = change.axis === "row" ? [moved(row), col] : [row, moved(col)];
      return landedRow === null || landedCol === null ? [] : [{ row: landedRow, col: landedCol }];
    }),
  );
}

describe("merges follow inserted and deleted rows and columns", () => {
  it("moves, widens, narrows or drops a block as Excel does", () => {
    const merges = ["B2:C3", "A5:D5", "E1:E2"];
    assert.deepEqual(withMergesShifted(merges, axisChange("row", "insert", 1, 2)), ["B4:C5", "A7:D7", "E3:E4"]);
    assert.deepEqual(withMergesShifted(merges, axisChange("row", "insert", 3, 1)), ["B2:C4", "A6:D6", "E1:E2"]);
    assert.deepEqual(withMergesShifted(merges, axisChange("row", "delete", 2, 1)), ["B2:C2", "A4:D4"]);
    assert.deepEqual(withMergesShifted(merges, axisChange("row", "delete", 5, 1)), ["B2:C3", "E1:E2"]);
    assert.deepEqual(withMergesShifted(merges, axisChange("column", "delete", 2, 2)), ["A5:B5", "C1:C2"]);
    assert.deepEqual(withMergesShifted(merges, axisChange("column", "insert", 3, 1)), ["B2:D3", "A5:E5", "F1:F2"]);
    assert.deepEqual(withMergesShifted(undefined, axisChange("row", "insert", 1, 1)), []);
  });

  it("are moved on the changed sheet by withAxisChange, and left alone on another", () => {
    const sheets: SpreadsheetSheet[] = [
      { name: "S", data: [["Title"]], merges: ["A1:C1"] },
      { name: "T", data: [["x"]], merges: ["A1:B1"] },
    ];
    const after = withAxisChange(sheets, axisChange("column", "insert", 1, 1));
    assert.ok(Array.isArray(after));
    assert.deepEqual(
      after.map((sheet) => sheet.merges),
      [["B1:D1"], ["A1:B1"]],
    );
  });

  const SEED = Math.floor(Math.random() * 1_000_000);
  const CASES = 2000;
  const SPAN = 12;
  const random = seededRandom(SEED);
  const index = (): number => Math.floor(random() * SPAN);

  it(`is the bounding box of where the block's cells land, or nothing when at most one does (seed ${SEED})`, () => {
    Array.from({ length: CASES }).forEach(() => {
      const [top, bottom, left, right] = [index(), index(), index(), index()];
      const block = { top: Math.min(top, bottom), bottom: Math.max(top, bottom), left: Math.min(left, right), right: Math.max(left, right) };
      if (block.top === block.bottom && block.left === block.right) return;
      const change = axisChange(pick(random, ["row", "column"]), pick(random, ["insert", "delete"]), index() + 1, index() + 1);
      const landed = landedCells(block, change);
      const box = {
        top: Math.min(...landed.map((cell) => cell.row)),
        bottom: Math.max(...landed.map((cell) => cell.row)),
        left: Math.min(...landed.map((cell) => cell.col)),
        right: Math.max(...landed.map((cell) => cell.col)),
      };
      const single = landed.length === 0 || (box.top === box.bottom && box.left === box.right);
      assert.deepEqual(shiftedBlock(block, change), single ? null : box, JSON.stringify({ block, change }));
    });
  });
});
