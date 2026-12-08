// Merged cells (#1102): the blocks a sheet's `merges` makes, covered cells emptied as Excel keeps only a
// block's top-left value (https://support.microsoft.com/en-us/office/merge-and-unmerge-cells-5cbd15d5-9375-4540-907f-c673a93fcedf),
// formulas reading a covered cell as blank, and the reply naming what was refused or dropped.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { ToolContext } from "gui-chat-protocol";
import { isCovered, mergedCellsNote, readMerges, spansRows, withMergesApplied, withWorkbookMerges } from "../../src/core/mergedCells.ts";
import { calculatedWorkbook } from "../../src/core/workbookCells.ts";
import { executeSpreadsheet } from "../../src/core/plugin.ts";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.ts";
import type { SpreadsheetSheet } from "../../src/core/types.ts";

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
    assert.match(mergedCellsNote([{ sheet: "S", dropped, problems: [] }]), /A11 and 2 more\.$/);
  });
});
