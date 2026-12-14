// Cells written into a sheet as a block, and a cell copied elsewhere with its formula moved.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { copiedCell, effectiveWrites, isEmptyCell, storedValue, withCellsWritten, withValue, writesLockedCell } from "../../src/vue/cellBlocks.ts";
import type { StorableCell } from "../../src/core/types.ts";

const holed = (cells: StorableCell[], index: number): StorableCell[] => {
  const copy = [...cells];
  delete copy[index];
  return copy;
};

describe("storedValue and isEmptyCell", () => {
  it("read a bare value and a { v } alike", () => {
    assert.equal(storedValue(5), 5);
    assert.equal(storedValue({ v: "=A1", f: "0" }), "=A1");
    assert.equal(storedValue({ f: "0" }), undefined);
    assert.equal(storedValue(null), null);
    assert.equal(storedValue(undefined), undefined);
  });

  it("count no cell, null, {} and empty text as empty, and 0, FALSE and a space as filled", () => {
    [undefined, null, "", { v: "" }, { v: null }, {}, { s: { bold: true } }].forEach((cell) => assert.equal(isEmptyCell(cell), true, JSON.stringify(cell)));
    [0, false, " ", { v: 0 }, { v: false }, "=A1"].forEach((cell) => assert.equal(isEmptyCell(cell), false, JSON.stringify(cell)));
  });
});

describe("withValue", () => {
  it("keeps the template's format and style, and leaves its rich text with the old text", () => {
    const template: StorableCell = { v: "Item 1", f: "@", s: { italic: true }, runs: [{ t: "Item", s: { bold: true } }, { t: " 1" }] };
    assert.deepEqual(withValue(template, "Item 2"), { v: "Item 2", f: "@", s: { italic: true } });
    assert.deepEqual(withValue({ v: 1, f: "0.0" }, 2), { v: 2, f: "0.0" });
    assert.equal(withValue(5, 6), 6);
    assert.equal(withValue(undefined, "a"), "a");
  });
});

describe("copiedCell", () => {
  it("moves a formula's relative references, bare or in { v }, and keeps format and style", () => {
    assert.equal(copiedCell("=A1*2", { rows: 1, cols: 0 }), "=A2*2");
    assert.deepEqual(copiedCell({ v: "=$A1+B$1", f: "0.0", s: { bold: true } }, { rows: 2, cols: 1 }), { v: "=$A3+C$1", f: "0.0", s: { bold: true } });
  });

  it("copies a value, a logical and text as they are, and an empty cell as null", () => {
    assert.equal(copiedCell(5, { rows: 1, cols: 1 }), 5);
    assert.equal(copiedCell(true, { rows: 1, cols: 1 }), true);
    assert.equal(copiedCell("A1", { rows: 1, cols: 1 }), "A1");
    assert.deepEqual(copiedCell({ v: 2, f: "0%" }, { rows: 1, cols: 0 }), { v: 2, f: "0%" });
    assert.deepEqual(copiedCell({ f: "0%" }, { rows: 1, cols: 0 }), { f: "0%" });
    assert.equal(copiedCell(null, { rows: 1, cols: 0 }), null);
    assert.equal(copiedCell(undefined, { rows: 1, cols: 0 }), null);
  });

  it("gives a copy, not the stored cell itself", () => {
    const cell = { v: 1 };
    const copy = copiedCell(cell, { rows: 1, cols: 0 });
    assert.notEqual(copy, cell);
  });
});

describe("withCellsWritten", () => {
  it("writes each cell, leaving the data it was given as it was", () => {
    const data: StorableCell[][] = [
      [1, 2],
      [3, 4],
    ];
    const written = withCellsWritten(data, [
      { row: 0, col: 1, cell: "x" },
      { row: 1, col: 0, cell: null },
    ]);
    assert.deepEqual(written, [
      [1, "x"],
      [null, 4],
    ]);
    assert.deepEqual(data, [
      [1, 2],
      [3, 4],
    ]);
  });

  it("adds the rows and cells a write past the data needs, as empty", () => {
    assert.deepEqual(withCellsWritten([[1]], [{ row: 2, col: 2, cell: 9 }]), [[1], [], [null, null, 9]]);
    assert.deepEqual(withCellsWritten([], [{ row: 0, col: 0, cell: 1 }]), [[1]]);
  });

  it("reads a hole in a row as the null it is saved as", () => {
    assert.deepEqual(withCellsWritten([holed([1, 2, 3], 1)], []), [[1, null, 3]]);
  });

  it("lets a later write to the same cell win", () => {
    assert.deepEqual(
      withCellsWritten(
        [[0]],
        [
          { row: 0, col: 0, cell: 1 },
          { row: 0, col: 0, cell: 2 },
        ],
      ),
      [[2]],
    );
  });
});

describe("effectiveWrites", () => {
  it("drops an empty cell written where nothing is stored, and keeps one that empties a cell", () => {
    const data: StorableCell[][] = [[1, null]];
    const writes = [
      { row: 0, col: 0, cell: null },
      { row: 0, col: 1, cell: null },
      { row: 5, col: 5, cell: null },
      { row: 5, col: 6, cell: 3 },
    ];
    assert.deepEqual(effectiveWrites(data, writes), [writes[0], writes[3]]);
  });
});

describe("writesLockedCell", () => {
  // B2:C3, 0-based rows 1-2 and columns 1-2, unlocked on a protected sheet.
  const protectedSheet = { unlocked: [{ top: 1, left: 1, bottom: 2, right: 2 }] };

  it("allows every write on a sheet that is not protected, and no writes at all on any sheet", () => {
    assert.equal(
      writesLockedCell(null, [
        { row: 0, col: 0 },
        { row: 1048575, col: 16383 },
      ]),
      false,
    );
    assert.equal(writesLockedCell(protectedSheet, []), false);
    assert.equal(writesLockedCell({ unlocked: [] }, []), false);
  });

  it("allows writes that all land inside unlocked ranges, their corners included", () => {
    const corners = [
      { row: 1, col: 1 },
      { row: 1, col: 2 },
      { row: 2, col: 1 },
      { row: 2, col: 2 },
    ];
    assert.equal(writesLockedCell(protectedSheet, corners), false);
  });

  it("refuses when any write lands on a locked cell, just past an unlocked range or anywhere on a sheet with none", () => {
    assert.equal(
      writesLockedCell(protectedSheet, [
        { row: 1, col: 1 },
        { row: 3, col: 1 },
      ]),
      true,
    );
    assert.equal(writesLockedCell(protectedSheet, [{ row: 1, col: 3 }]), true);
    assert.equal(writesLockedCell(protectedSheet, [{ row: 0, col: 1 }]), true);
    assert.equal(writesLockedCell({ unlocked: [] }, [{ row: 1, col: 1 }]), true);
  });
});
