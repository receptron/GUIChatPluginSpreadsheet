// A block pasted from the clipboard's tab-separated text, as Excel and Sheets copy a range.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { blockCellCount, MAX_PASTE_CELLS, pastedBlock, pastedCell, pastedValues, pasteWrites, shownRowsFrom } from "../../src/vue/cellPaste.ts";
import { rangeAsTsv } from "../../src/vue/copyRange.ts";
import { withCellsWritten } from "../../src/vue/cellBlocks.ts";
import type { StorableCell } from "../../src/core/types.ts";
import { SHEETS_FRAGMENT } from "./clipboardFragments.ts";

describe("pastedValues", () => {
  it("reads rows split by line breaks and cells split by tabs, a final line break adding no row", () => {
    assert.deepEqual(pastedValues("a\tb\r\nc\td\r\n"), [
      ["a", "b"],
      ["c", "d"],
    ]);
    assert.deepEqual(pastedValues("x"), [["x"]]);
    assert.deepEqual(pastedValues(""), []);
    // Excel's copy of one blank cell: a paste of it empties the cell.
    assert.deepEqual(pastedValues("\r\n"), [[null]]);
  });

  it("reads numbers, logicals and formulas as a typed cell does, and keeps codes and dates as their text", () => {
    assert.deepEqual(pastedValues("1\t-2.5\t1e3\tTRUE\tfalse\t=A1*2\t007\t2025-01-15\t12345678901234567890"), [
      [1, -2.5, 1000, true, false, "=A1*2", "007", "2025-01-15", "12345678901234567890"],
    ]);
  });

  it("reads an empty field as null, keeping the block's shape", () => {
    assert.deepEqual(pastedValues("1\t\t3\n\t\t"), [
      [1, null, 3],
      [null, null, null],
    ]);
  });

  it("reads an empty or short line inside the block as a row of it, its missing cells empty", () => {
    assert.deepEqual(pastedValues("top\n\nbottom"), [["top"], [null], ["bottom"]]);
    assert.deepEqual(pastedValues("\n\n"), [[null], [null]]);
    assert.deepEqual(pastedValues("a\tb\nc\r\n\r\nd\te"), [
      ["a", "b"],
      ["c", null],
      [null, null],
      ["d", "e"],
    ]);
  });

  it("keeps a quoted cell with a tab, line break or quote in it one cell", () => {
    assert.deepEqual(pastedValues('"a\tb"\t"two\nlines"\t"say ""hi"""'), [["a\tb", "two\nlines", 'say "hi"']]);
  });

  it("gives back the cells a copy put on the clipboard", () => {
    const texts = [
      ["Name", "Qty", "Note"],
      ["Apple", "3", 'says "hi"\tthen'],
      ["", "-1.5", "TRUE"],
    ];
    const copied = rangeAsTsv(texts, { top: 0, left: 0, bottom: 2, right: 2 });
    assert.deepEqual(pastedValues(copied), [
      ["Name", "Qty", "Note"],
      ["Apple", 3, 'says "hi"\tthen'],
      [null, -1.5, true],
    ]);
  });
});

describe("blockCellCount", () => {
  it("counts the block's rows by its widest row", () => {
    assert.equal(blockCellCount([[1, 2, 3], [1]]), 6);
    assert.equal(blockCellCount([]), 0);
    assert.equal(blockCellCount([[]]), 0);
  });

  it("is limited to the cells a CSV loads", () => {
    assert.ok(MAX_PASTE_CELLS > 0);
  });
});

describe("shownRowsFrom", () => {
  it("counts the rows from the first on, the hidden ones skipped", () => {
    assert.deepEqual(shownRowsFrom(2, 3, new Set()), [2, 3, 4]);
    assert.deepEqual(shownRowsFrom(2, 3, new Set([2, 4, 9])), [3, 5, 6]);
    assert.deepEqual(shownRowsFrom(0, 0, new Set([0])), []);
  });
});

describe("pastedCell", () => {
  it("keeps the format and style of the cell it replaces, as a text paste does", () => {
    assert.deepEqual(pastedCell({ v: 1, f: "0%", s: { bold: true } }, 5), { v: 5, f: "0%", s: { bold: true } });
    assert.deepEqual(pastedCell(7, "x"), { v: "x" });
    assert.deepEqual(pastedCell(undefined, true), { v: true });
    assert.deepEqual(pastedCell(null, 0), { v: 0 });
  });

  it("writes a number pasted with its format in that format, keeping the replaced cell's style", () => {
    assert.deepEqual(pastedCell({ v: 1, f: "0%", s: { bold: true } }, { v: 0.5, f: "0.00" }), { v: 0.5, f: "0.00", s: { bold: true } });
    assert.deepEqual(pastedCell(null, { v: 45672, f: "m/d/yyyy" }), { v: 45672, f: "m/d/yyyy" });
  });

  it("empties the cell for an empty field, leaving its look", () => {
    assert.equal(pastedCell({ v: 1 }, null), null);
    assert.equal(pastedCell(3, null), null);
    assert.equal(pastedCell(undefined, null), null);
    assert.deepEqual(pastedCell({ v: 1, f: "0.0" }, null), { f: "0.0" });
  });
});

describe("pasteWrites", () => {
  it("empties the cell under an empty line of the block, keeping its look", () => {
    const data: StorableCell[][] = [["x"], [{ v: "old", f: "0.0" }], ["y"]];
    assert.deepEqual(withCellsWritten(data, pasteWrites(data, pastedValues("top\n\nbottom"), { row: 0, col: 0 })), [
      [{ v: "top" }],
      [{ f: "0.0" }],
      [{ v: "bottom" }],
    ]);
  });

  it("writes the block from its top-left cell, growing the sheet where it reaches past it", () => {
    const data: StorableCell[][] = [
      [1, 2],
      [3, 4],
    ];
    const values = pastedValues("a\tb\nc\td");
    assert.deepEqual(withCellsWritten(data, pasteWrites(data, values, { row: 1, col: 1 })), [
      [1, 2],
      [3, { v: "a" }, { v: "b" }],
      [null, { v: "c" }, { v: "d" }],
    ]);
  });

  it("copied then pasted elsewhere gives the same values there", () => {
    const texts = [
      ["1", "x"],
      ["TRUE", "=B1"],
    ];
    const values = pastedValues(rangeAsTsv(texts, { top: 0, left: 0, bottom: 1, right: 1 }));
    const pasted = withCellsWritten([], pasteWrites([], values, { row: 0, col: 3 }));
    assert.deepEqual(pasted, [
      [null, null, null, { v: 1 }, { v: "x" }],
      [null, null, null, { v: true }, { v: "=B1" }],
    ]);
  });

  it("lands on the shown rows only, skipping the rows a filter hides, so a filtered copy pastes back where it came from", () => {
    const data: StorableCell[][] = [["a"], ["hidden"], ["b"], ["c"]];
    const values = pastedValues("x\ny");
    assert.deepEqual(withCellsWritten(data, pasteWrites(data, values, { row: 0, col: 0 }, new Set([1]))), [[{ v: "x" }], ["hidden"], [{ v: "y" }], ["c"]]);
  });

  // Past a hidden row the formula is written for the cell it lands on, as a copied formula moves by how far it went.
  it("writes a Sheets formula for the cell it lands on, a filter's hidden rows skipped", () => {
    const { rows } = pastedBlock("", SHEETS_FRAGMENT);
    assert.deepEqual(withCellsWritten([], pasteWrites([], rows, { row: 4, col: 2 }))[5], [null, null, { v: true }, { v: "=C5*2" }]);
    assert.deepEqual(withCellsWritten([], pasteWrites([], rows, { row: 0, col: 0 }, new Set([1])))[2], [{ v: true }, { v: "=A2*2" }]);
  });

  it("leaves out the cells past the grid's last row and column", () => {
    const values = pastedValues("1\t2\n3\t4");
    assert.deepEqual(
      pasteWrites([], values, { row: 1_048_575, col: 16_383 }).map(({ row, col }) => [row, col]),
      [[1_048_575, 16_383]],
    );
  });
});

describe("pastedBlock", () => {
  it("takes the table of the HTML when it holds one alone, else the text", () => {
    const table = '<table><tr><td x:num="1.25" style="mso-number-format:Fixed">1.3</td></tr></table>';
    assert.deepEqual(pastedBlock("1.3", table), { rows: [[{ v: 1.25, f: "0.00" }]], cellCount: 1 });
    assert.deepEqual(pastedBlock("a\tb", ""), { rows: [["a", "b"]], cellCount: 2 });
    assert.deepEqual(pastedBlock("a\tb", "<p>a b</p>"), { rows: [["a", "b"]], cellCount: 2 });
    assert.deepEqual(pastedBlock("", ""), { rows: [], cellCount: 0 });
  });

  it("counts a table past the paste's limit without laying out its cells", () => {
    const rows = Array.from({ length: 101 }, () => "<tr><td colspan=1000>x</td></tr>").join("");
    const block = pastedBlock("x", `<table>${rows}</table>`);
    assert.equal(block.cellCount > MAX_PASTE_CELLS, true);
    assert.deepEqual(block.rows, []);
  });
});
