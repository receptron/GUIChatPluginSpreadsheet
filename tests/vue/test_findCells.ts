import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ANY_CASE_ANYWHERE, findMatches, indexAfter, indexFrom, stepMatch, storedTextOf, textHolds } from "../../src/vue/findCells.js";
import { pick, seededRandom } from "../engine/seededRandom.js";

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

describe("findMatches with options", () => {
  const texts = [["Apple", "apple pie", "APPLE"]];
  const data = [["Apple", "apple pie", { v: '=UPPER("apple")' }]];

  it("tells capitals apart when asked", () => {
    assert.deepEqual(findMatches(texts, data, "apple", { matchCase: true, wholeCell: false }), [
      { row: 0, col: 1 },
      { row: 0, col: 2 },
    ]);
  });

  it("matches only a whole text, the shown text or the formula", () => {
    assert.deepEqual(findMatches(texts, data, "apple", { matchCase: false, wholeCell: true }), [
      { row: 0, col: 0 },
      { row: 0, col: 2 },
    ]);
    assert.deepEqual(findMatches(texts, data, '=UPPER("apple")', { matchCase: true, wholeCell: true }), [{ row: 0, col: 2 }]);
    assert.deepEqual(findMatches(texts, data, "Apple", { matchCase: true, wholeCell: true }), [{ row: 0, col: 0 }]);
  });
});

describe("findMatches in contents", () => {
  const texts = [["$5,000.00", "3", "Apple", "TRUE"]];
  const data = [[{ v: 5000, f: "$#,##0.00" }, { v: "=SUM(A2:A3)" }, "Apple", true]];

  it("matches by what a cell stores, not by the text it shows", () => {
    assert.deepEqual(findMatches(texts, data, "5,000", ANY_CASE_ANYWHERE, true), []);
    assert.deepEqual(findMatches(texts, data, "5000", ANY_CASE_ANYWHERE, true), [{ row: 0, col: 0 }]);
    assert.deepEqual(findMatches(texts, data, "3", ANY_CASE_ANYWHERE, true), [{ row: 0, col: 1 }]);
    assert.deepEqual(findMatches(texts, data, "sum", ANY_CASE_ANYWHERE, true), [{ row: 0, col: 1 }]);
    assert.deepEqual(findMatches(texts, data, "true", ANY_CASE_ANYWHERE, true), [{ row: 0, col: 3 }]);
  });

  it("does not match a formula by its result, nor a cell only the calculation fills", () => {
    assert.deepEqual(findMatches([["7", "spilled"]], [[{ v: "=3+4" }]], "7", ANY_CASE_ANYWHERE, true), []);
    assert.deepEqual(findMatches([["7", "spilled"]], [[{ v: "=3+4" }]], "spilled", ANY_CASE_ANYWHERE, true), []);
  });

  it("keeps the options", () => {
    assert.deepEqual(findMatches(texts, data, "apple", { matchCase: true, wholeCell: false }, true), []);
    assert.deepEqual(findMatches(texts, data, "appl", { matchCase: false, wholeCell: true }, true), []);
    assert.deepEqual(findMatches(texts, data, "apple", { matchCase: false, wholeCell: true }, true), [{ row: 0, col: 2 }]);
  });
});

describe("storedTextOf", () => {
  it("reads a constant as written and a formula as stored, bare or in the `{ v }` form", () => {
    assert.equal(storedTextOf("Apple"), "Apple");
    assert.equal(storedTextOf({ v: 1.5, f: "0.0" }), "1.5");
    assert.equal(storedTextOf(true), "TRUE");
    assert.equal(storedTextOf({ v: false }), "FALSE");
    assert.equal(storedTextOf("=A1+1"), "=A1+1");
  });

  it("is null for a cell that stores nothing", () => {
    [null, undefined, {}, { v: null }, { v: { nested: 1 } }].forEach((cell) => assert.equal(storedTextOf(cell), null, JSON.stringify(cell)));
  });
});

describe("textHolds", () => {
  it("answers each combination of the options", () => {
    assert.equal(textHolds("Apple pie", "apple", { matchCase: false, wholeCell: false }), true);
    assert.equal(textHolds("Apple pie", "apple", { matchCase: true, wholeCell: false }), false);
    assert.equal(textHolds("Apple pie", "apple", { matchCase: false, wholeCell: true }), false);
    assert.equal(textHolds("Apple", "apple", { matchCase: false, wholeCell: true }), true);
    assert.equal(textHolds("Apple", "apple", { matchCase: true, wholeCell: true }), false);
    assert.equal(textHolds("", "", { matchCase: true, wholeCell: true }), true);
  });
});

describe("indexAfter", () => {
  const matches = [
    { row: 0, col: 2 },
    { row: 1, col: 0 },
    { row: 1, col: 3 },
  ];

  it("goes on from the first match after the cell in reading order", () => {
    assert.equal(indexAfter(matches, { row: 0, col: 2 }), 1);
    assert.equal(indexAfter(matches, { row: 0, col: 0 }), 0);
    assert.equal(indexAfter(matches, { row: 1, col: 1 }), 2);
  });

  it("wraps to the first after the last, and answers 0 with no match", () => {
    assert.equal(indexAfter(matches, { row: 1, col: 3 }), 0);
    assert.equal(indexAfter(matches, { row: 9, col: 0 }), 0);
    assert.equal(indexAfter([], { row: 0, col: 0 }), 0);
  });
});

const GENERATED_PAIRS = 5000;
const PIECES = ["a", "A", "İ", "ß", "Σ", "ς", "é", ".", " ", "=", "SUM(", "1", ""];
const baseSeed = Number(process.env["FIND_CELLS_SEED"] ?? Date.now() % 1_000_000);

describe(`textHolds with the options off (seed ${baseSeed})`, () => {
  it("matches as the find box always has: the query inside the text, both lowered", () => {
    const random = seededRandom(baseSeed);
    const text = () => Array.from({ length: Math.floor(random() * 5) }, () => pick(random, PIECES)).join("");
    Array.from({ length: GENERATED_PAIRS }).forEach(() => {
      const [haystack, needle] = [text(), text()];
      assert.equal(
        textHolds(haystack, needle, ANY_CASE_ANYWHERE),
        haystack.toLowerCase().includes(needle.toLowerCase()),
        `seed ${baseSeed}: ${haystack} / ${needle}`,
      );
    });
  });
});

describe("indexFrom", () => {
  const matches = [
    { row: 0, col: 2 },
    { row: 1, col: 0 },
    { row: 1, col: 3 },
  ];

  it("stays on a match at the cell, else the first one after it", () => {
    assert.equal(indexFrom(matches, { row: 1, col: 0 }), 1);
    assert.equal(indexFrom(matches, { row: 0, col: 3 }), 1);
    assert.equal(indexFrom(matches, { row: 1, col: 3 }), 2);
  });

  it("wraps to the first past the last, and answers 0 with no match", () => {
    assert.equal(indexFrom(matches, { row: 1, col: 4 }), 0);
    assert.equal(indexFrom([], { row: 0, col: 0 }), 0);
  });
});
