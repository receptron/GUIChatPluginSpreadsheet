import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { findMatches, stepMatch } from "../../src/vue/findCells.js";

describe("findMatches", () => {
  const data = [
    ["Item", "Total", "Note"],
    ["Apple", { v: "=VLOOKUP(A2,Prices!A:B,2,FALSE)" }, "fresh"],
    ["Pear", "=Sheet2!B3*2", null],
  ];
  const texts = [
    ["Item", "Total", "Note"],
    ["Apple", "$1,234.50", "fresh"],
    ["Pear", "#REF!", ""],
  ];

  it("matches the shown text, ignoring case, in reading order", () => {
    assert.deepEqual(findMatches(texts, data, "e"), [
      { row: 0, col: 0 },
      { row: 0, col: 2 },
      { row: 1, col: 0 },
      { row: 1, col: 1 },
      { row: 1, col: 2 },
      { row: 2, col: 0 },
      { row: 2, col: 1 },
    ]);
    assert.deepEqual(findMatches(texts, data, "APPLE"), [{ row: 1, col: 0 }]);
    assert.deepEqual(findMatches(texts, data, "1,234"), [{ row: 1, col: 1 }]);
  });

  it("matches a formula, in the stored `{ v }` form or bare, though its text shows only the result", () => {
    assert.deepEqual(findMatches(texts, data, "vlookup"), [{ row: 1, col: 1 }]);
    assert.deepEqual(findMatches(texts, data, "sheet2!"), [{ row: 2, col: 1 }]);
  });

  it("matches a cell that only the calculation fills, such as a spilled value", () => {
    assert.deepEqual(findMatches([["1"], ["2"]], [["=SEQUENCE(2)"]], "2"), [
      { row: 0, col: 0 },
      { row: 1, col: 0 },
    ]);
  });

  it("matches nothing for an empty query, a missing value or empty sheets", () => {
    assert.deepEqual(findMatches(texts, data, ""), []);
    assert.deepEqual(findMatches(texts, data, "banana"), []);
    assert.deepEqual(findMatches([], [], "a"), []);
  });

  it("treats the query as text, not a pattern", () => {
    assert.deepEqual(findMatches([["a.b", "axb", "(x)"]], [], "."), [{ row: 0, col: 0 }]);
    assert.deepEqual(findMatches([["a.b", "axb", "(x)"]], [], "(x"), [{ row: 0, col: 2 }]);
  });
});

describe("stepMatch", () => {
  it("steps forward and back, wrapping at either end", () => {
    assert.equal(stepMatch(0, 3, 1), 1);
    assert.equal(stepMatch(2, 3, 1), 0);
    assert.equal(stepMatch(0, 3, -1), 2);
    assert.equal(stepMatch(1, 3, -1), 0);
    assert.equal(stepMatch(0, 1, 1), 0);
  });

  it("stays at 0 when there is no match", () => {
    assert.equal(stepMatch(0, 0, 1), 0);
    assert.equal(stepMatch(0, 0, -1), 0);
  });
});
