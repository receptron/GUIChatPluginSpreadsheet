// Where a query occurs in a text: as the find box matches it, mapped back to the text's own positions,
// including characters whose lowered form is longer or depends on what follows.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { occurrences, type TextRange } from "../../src/vue/textOccurrences.ts";
import { textHolds } from "../../src/vue/findCells.ts";
import { pick, seededRandom } from "../engine/seededRandom.ts";

describe("occurrences", () => {
  it("finds each occurrence left to right, without overlap", () => {
    assert.deepEqual(occurrences("abcabc", "bc", true), [
      { start: 1, end: 3 },
      { start: 4, end: 6 },
    ]);
    assert.deepEqual(occurrences("aaaa", "aa", true), [
      { start: 0, end: 2 },
      { start: 2, end: 4 },
    ]);
    assert.deepEqual(occurrences("aaa", "aa", true), [{ start: 0, end: 2 }]);
  });

  it("ignores case unless asked to match it", () => {
    assert.deepEqual(occurrences("Apple", "aPPLE", false), [{ start: 0, end: 5 }]);
    assert.deepEqual(occurrences("Apple", "aPPLE", true), []);
  });

  it("has none for an empty query or text", () => {
    assert.deepEqual(occurrences("abc", "", false), []);
    assert.deepEqual(occurrences("", "a", false), []);
  });

  it("covers the whole of a character whose lowered form is longer", () => {
    // İ lowers to i and a combining dot: a find of either part, or of both, covers the İ.
    assert.deepEqual(occurrences("xİy", "i", false), [{ start: 1, end: 2 }]);
    assert.deepEqual(occurrences("xİy", "i̇", false), [{ start: 1, end: 2 }]);
    assert.deepEqual(occurrences("xİy", "̇y", false), [{ start: 1, end: 3 }]);
    assert.deepEqual(occurrences("İİ", "i", false), [
      { start: 0, end: 1 },
      { start: 1, end: 2 },
    ]);
  });

  it("lowers a sigma as the whole text lowers it, final or not", () => {
    assert.deepEqual(occurrences("ΟΔΟΣ", "ς", false), [{ start: 3, end: 4 }]);
    assert.deepEqual(occurrences("ΣΑ", "σ", false), [{ start: 0, end: 1 }]);
  });

  it("keeps a character outside the BMP whole", () => {
    assert.deepEqual(occurrences("a😀A", "a", false), [
      { start: 0, end: 1 },
      { start: 3, end: 4 },
    ]);
    assert.deepEqual(occurrences("a😀A", "😀", true), [{ start: 1, end: 3 }]);
    // Half of the emoji, matching case or not, covers all of it.
    assert.deepEqual(occurrences("a😀A", "\ud83d", true), [{ start: 1, end: 3 }]);
    assert.deepEqual(occurrences("a😀A", "\ude00", false), [{ start: 1, end: 3 }]);
  });
});

const ALPHABET = ["a", "A", "i", "I", "İ", "̇", "Σ", "σ", "ς", "ß", "😀", "\ud83d", " ", "x"];
const GENERATED_PAIRS = 5000;
const baseSeed = Number(process.env["TEXT_OCCURRENCES_SEED"] ?? Date.now() % 1_000_000);

const isOrderedWithin = (found: readonly TextRange[], length: number): boolean =>
  found.every(({ start, end }, index) => start < end && end <= length && start >= (found[index - 1]?.end ?? 0));

describe(`occurrences over generated texts (seed ${baseSeed})`, () => {
  it("finds something exactly when the find box matches, in order, inside the text", () => {
    const random = seededRandom(baseSeed);
    const text = (longest: number) => Array.from({ length: Math.floor(random() * (longest + 1)) }, () => pick(random, ALPHABET)).join("");
    Array.from({ length: GENERATED_PAIRS }).forEach(() => {
      const [haystack, query, matchCase] = [text(6), text(2), random() < 0.5];
      const found = occurrences(haystack, query, matchCase);
      const label = `seed ${baseSeed}: ${JSON.stringify({ haystack, query, matchCase })}`;
      assert.equal(found.length > 0, query !== "" && textHolds(haystack, query, { matchCase, wholeCell: false }), label);
      assert.ok(isOrderedWithin(found, haystack.length), label);
    });
  });
});
