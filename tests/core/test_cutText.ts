import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { cutJson, cutText, longestCutText, QUOTE_CHARACTER_LIMIT } from "../../src/core/cutText.js";

const GRINNING = "\u{1F600}";
const HIGH_SURROGATE = "\uD83D";
const LOW_SURROGATE = "\uDE00";
const COMBINING_ACUTE = "́";
const characters = (text: string): string[] => Array.from(text);
const CUT_MARK = /… \[(\d+) more characters?\]$/;

describe("cutText keeps a short text whole", () => {
  const whole: [string, string][] = [
    ["empty", ""],
    ["one character", "a"],
    ["at the limit", "x".repeat(QUOTE_CHARACTER_LIMIT)],
    ["astral characters at the limit, twice the limit in UTF-16 units", GRINNING.repeat(QUOTE_CHARACTER_LIMIT)],
    ["Japanese at the limit", "表".repeat(QUOTE_CHARACTER_LIMIT)],
    ["text that already ends like a cut", "abc… [3 more characters]"],
  ];
  whole.forEach(([label, text]) => it(label, () => assert.equal(cutText(text), text)));
});

describe("cutText cuts a long text and counts what it cut", () => {
  it("one character past the limit", () => {
    assert.equal(cutText("x".repeat(QUOTE_CHARACTER_LIMIT + 1)), `${"x".repeat(QUOTE_CHARACTER_LIMIT)}… [1 more character]`);
  });
  it("many past the limit", () => {
    assert.equal(cutText("x".repeat(100_000)), `${"x".repeat(QUOTE_CHARACTER_LIMIT)}… [${100_000 - QUOTE_CHARACTER_LIMIT} more characters]`);
  });
  it("astral characters, never splitting a surrogate pair, counting each pair once", () => {
    assert.equal(cutText(GRINNING.repeat(QUOTE_CHARACTER_LIMIT + 2)), `${GRINNING.repeat(QUOTE_CHARACTER_LIMIT)}… [2 more characters]`);
  });
  it("a pair straddling the limit in UTF-16 units stays whole", () => {
    const text = `${"x".repeat(QUOTE_CHARACTER_LIMIT - 1)}${GRINNING}${"y".repeat(3)}`;
    assert.equal(cutText(text), `${"x".repeat(QUOTE_CHARACTER_LIMIT - 1)}${GRINNING}… [3 more characters]`);
  });
  it("multibyte text in the Basic Multilingual Plane", () => {
    assert.equal(cutText("表".repeat(QUOTE_CHARACTER_LIMIT * 2)), `${"表".repeat(QUOTE_CHARACTER_LIMIT)}… [${QUOTE_CHARACTER_LIMIT} more characters]`);
  });
  it("a combining mark counts as its own character", () => {
    const text = `e${COMBINING_ACUTE}`.repeat(QUOTE_CHARACTER_LIMIT);
    assert.equal(cutText(text), `${`e${COMBINING_ACUTE}`.repeat(QUOTE_CHARACTER_LIMIT / 2)}… [${QUOTE_CHARACTER_LIMIT} more characters]`);
  });
  it("a lone surrogate counts as one character", () => {
    const text = `${LOW_SURROGATE}${"x".repeat(QUOTE_CHARACTER_LIMIT)}${HIGH_SURROGATE}`;
    assert.equal(cutText(text), `${LOW_SURROGATE}${"x".repeat(QUOTE_CHARACTER_LIMIT - 1)}… [2 more characters]`);
  });
  it("a given limit", () => {
    assert.equal(cutText("abcdef", 2), "ab… [4 more characters]");
    assert.equal(cutText("ab", 2), "ab");
  });
});

const PIECES = ["x", "表", GRINNING, COMBINING_ACUTE, HIGH_SURROGATE, LOW_SURROGATE, '"', " "];
const CASES = 3_000;
const LONGEST_PIECES = QUOTE_CHARACTER_LIMIT * 3;
const SEED = 20_261_207;

/** A seeded generator of numbers in [0, 1), so a failure can be run again. */
function randomFrom(seed: number): () => number {
  const state = { value: seed };
  return () => {
    state.value = (state.value * 1_103_515_245 + 12_345) % 2_147_483_648;
    return state.value / 2_147_483_648;
  };
}

describe(`cutText over generated texts (seed ${SEED})`, () => {
  const random = randomFrom(SEED);
  const texts = Array.from({ length: CASES }, () =>
    Array.from({ length: Math.floor(random() * LONGEST_PIECES) }, () => PIECES[Math.floor(random() * PIECES.length)] ?? "x").join(""),
  );
  it("keeps the first characters whole, counts the rest, and is never longer than longestCutText", () => {
    const longest = longestCutText().length;
    texts.forEach((text) => {
      const cut = cutText(text);
      const all = characters(text);
      assert.ok(cut.length <= Math.max(text.length, longest), text);
      if (all.length <= QUOTE_CHARACTER_LIMIT) return assert.equal(cut, text);
      const more = Number(CUT_MARK.exec(cut)?.[1]);
      assert.equal(more, all.length - QUOTE_CHARACTER_LIMIT, text);
      assert.equal(cut.replace(CUT_MARK, ""), all.slice(0, QUOTE_CHARACTER_LIMIT).join(""), text);
      assert.ok(cut.length <= longest, text);
    });
  });
});

describe("cutJson", () => {
  it("shows a text within the limit as its whole JSON text", () => {
    const atLimit = "x".repeat(QUOTE_CHARACTER_LIMIT);
    assert.equal(cutJson(atLimit), JSON.stringify(atLimit));
    assert.equal(cutJson('a"b\\c'), JSON.stringify('a"b\\c'));
    assert.equal(cutJson(""), '""');
  });
  it("cuts a longer text inside its quotes", () => {
    const long = "x".repeat(QUOTE_CHARACTER_LIMIT + 2);
    assert.equal(cutJson(long), JSON.stringify(`${"x".repeat(QUOTE_CHARACTER_LIMIT)}… [2 more characters]`));
  });
  it("shows anything else as its JSON text, cut", () => {
    assert.equal(cutJson(5), "5");
    assert.equal(cutJson(null), "null");
    assert.equal(cutJson(undefined), "undefined");
    assert.equal(cutJson({ a: 1 }), '{"a":1}');
    const long = Array.from({ length: QUOTE_CHARACTER_LIMIT }, (_, index) => index);
    assert.equal(cutJson(long), cutText(JSON.stringify(long)));
    assert.match(cutJson(long), /… \[\d+ more characters\]$/);
  });
});
