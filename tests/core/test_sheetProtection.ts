import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { protectionOf, readProtectionOf, readSheetProtection } from "../../src/core/sheetProtection.js";
import { protectionProblems, protectionProblemsNote } from "../../src/core/protectionProblems.js";
import { MAX_UNLOCKED_CELLS } from "../../src/core/unlockedCells.js";

const SHEET_ROWS = 10;
const read = (raw: unknown) => readSheetProtection(raw, SHEET_ROWS);

describe("readSheetProtection", () => {
  it("reads no protection when it is left out, null or false", () => {
    [undefined, null, false].forEach((raw) => assert.deepEqual(read(raw), { protection: null, problems: [] }, String(raw)));
  });

  it("locks every cell for true, an empty object or an empty list", () => {
    [true, {}, { unlocked: [] }].forEach((raw) => assert.deepEqual(read(raw), { protection: { unlocked: [] }, problems: [] }, JSON.stringify(raw)));
  });

  it("reads unlocked ranges, one range alone, and a whole column to the sheet's last row", () => {
    assert.deepEqual(read({ unlocked: ["B1:B3", "D5"] }).protection, {
      unlocked: [
        { top: 0, left: 1, bottom: 2, right: 1 },
        { top: 4, left: 3, bottom: 4, right: 3 },
      ],
    });
    assert.deepEqual(read({ unlocked: "C2:A1" }).protection, { unlocked: [{ top: 0, left: 0, bottom: 1, right: 2 }] });
    assert.deepEqual(read({ unlocked: ["B:B"] }).protection, { unlocked: [{ top: 0, left: 1, bottom: SHEET_ROWS - 1, right: 1 }] });
  });

  it("keeps the sheet protected and names each part it cannot read", () => {
    const { protection, problems } = read({ unlocked: ["B1:B3", "Other!A1", 5, ""], password: "x" });
    assert.deepEqual(protection, { unlocked: [{ top: 0, left: 1, bottom: 2, right: 1 }] });
    assert.deepEqual(problems, [
      '"password" is no protection property',
      'unlocked range "Other!A1" is no A1 range on this sheet, so its cells stay locked',
      "unlocked range 5 is no A1 range on this sheet, so its cells stay locked",
      'unlocked range "" is no A1 range on this sheet, so its cells stay locked',
    ]);
    ["yes", 1, ["A1"]].forEach((raw) => {
      const odd = read(raw);
      assert.deepEqual(odd.protection, { unlocked: [] }, JSON.stringify(raw));
      assert.equal(odd.problems.length, 1, JSON.stringify(raw));
    });
  });

  it("reads a sheet's own protection against its own rows", () => {
    const sheet = { name: "S", data: [[1], [2], [3]], protection: { unlocked: ["A:A"] } };
    assert.deepEqual(protectionOf(sheet), { unlocked: [{ top: 0, left: 0, bottom: 2, right: 0 }] });
    const unprotected = { name: "S", data: [] };
    assert.equal(protectionOf(unprotected), null);
    assert.equal(protectionOf(undefined), null);
    assert.deepEqual(readProtectionOf({ data: "not rows", protection: { unlocked: ["A:A"] } }).protection, {
      unlocked: [{ top: 0, left: 0, bottom: 0, right: 0 }],
    });
  });
});

describe("protectionProblems", () => {
  it("names unreadable parts by sheet and says nothing for a clean workbook", () => {
    const clean = protectionProblems([
      { name: "A", data: [], protection: { unlocked: ["B2"] } },
      { name: "B", data: [] },
    ]);
    assert.deepEqual(clean, { count: 0, samples: [] });
    assert.equal(protectionProblemsNote(clean), "");
    const found = protectionProblems([{ name: "Model", data: [], protection: { unlocked: ["B"] } }]);
    assert.deepEqual(found.samples, ['Model: unlocked range "B" is no A1 range on this sheet, so its cells stay locked']);
    assert.match(protectionProblemsNote(found), /^ 1 sheet protection part\(s\) need attention: Model: /);
  });

  it("says when the unlocked ranges hold more cells than the download unlocks", () => {
    const found = protectionProblems([{ name: "Big", data: [], protection: { unlocked: ["A1:Z10000"] } }]);
    assert.equal(found.count, 1);
    assert.match(
      found.samples[0] ?? "",
      new RegExp(`^Big: the unlocked ranges are too large for the Excel download, which unlocks at most ${MAX_UNLOCKED_CELLS.toLocaleString("en-US")} cells`),
    );
  });
});
