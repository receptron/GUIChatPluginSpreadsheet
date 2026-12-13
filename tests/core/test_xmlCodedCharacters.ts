// OOXML's `_xHHHH_` coding of a character, written and read back.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { decodedCharacters, encodedCharacters } from "../../src/core/xmlCodedCharacters.ts";

describe("decodedCharacters", () => {
  it("reads each _xHHHH_ as the character it codes, in either case of hex digit", () => {
    assert.equal(decodedCharacters("a_x0001_b"), "a\u0001b");
    assert.equal(decodedCharacters("_x000a__x000D_"), "\n\r");
    assert.equal(decodedCharacters("_x005F_"), "_");
    assert.equal(decodedCharacters("_xFFFF_"), "￿");
  });

  it("leaves alone a text with no whole code", () => {
    ["", "plain", "_x001_", "_x00011_", "_x00G1_", "x0001_", "_x0001", "_X0001_"].forEach((text) => assert.equal(decodedCharacters(text), text, text));
  });
});

const TAB = 0x09;
const LINE_FEED = 0x0a;
const FIRST_PRINTABLE = 0x20;

/** Whether XML holds `character` as written, a carriage return aside, which a parser reads as a line feed. */
const isXmlCharacter = (character: string): boolean => {
  const code = character.codePointAt(0) ?? 0;
  return code >= FIRST_PRINTABLE || code === TAB || code === LINE_FEED;
};

const SEED = Number(process.env["CODED_SEED"] ?? Date.now() % 100_000);
const SAMPLES = 2000;
const LONGEST = 12;
// The pieces texts are built of: codes and their parts, controls, surrogates and plain letters.
const PIECES = ["_", "x", "X", "_x", "_X", "_x0041_", "_x005F_", "0", "F", "a", "\u0001", "\t", "\r", "\n", "\ud800", "\udc00", "\ud83d\ude00", "\uffff", "&"];

/** A small seeded generator (mulberry32), so a failing text can be made again from the printed seed. */
function randomFrom(seed: number): () => number {
  const state = { value: seed };
  return () => {
    state.value = (state.value + 0x6d2b79f5) | 0;
    const mixed = Math.imul(state.value ^ (state.value >>> 15), 1 | state.value);
    const scrambled = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((scrambled ^ (scrambled >>> 14)) >>> 0) / 4294967296;
  };
}

describe("encodedCharacters", () => {
  it("codes what XML cannot hold or a parser reads otherwise, and the underscore of a text that reads as a code", () => {
    assert.equal(encodedCharacters("test_x0041_"), "test_x005F_x0041_");
    assert.equal(encodedCharacters("a\u0001\r\n\tb"), "a_x0001__x000D_\n\tb");
    assert.equal(encodedCharacters("x\ud800"), "x_xD800_");
    assert.equal(encodedCharacters("\ud83d\ude00 _x00G1_ _x001_"), "\ud83d\ude00 _x00G1_ _x001_");
    assert.equal(encodedCharacters("_xF000\ud800"), "_x005F_xF000_xD800_");
    assert.equal(encodedCharacters(""), "");
  });

  it("codes an underscore whose code the following text finishes, and only that", () => {
    assert.equal(encodedCharacters("_x", "F000"), "_x005F_x");
    assert.equal(encodedCharacters("a_xF00", "0_"), "a_x005F_xF00");
    assert.equal(encodedCharacters("\u0001_", "x0041"), "_x0001__x005F_");
    assert.equal(encodedCharacters("_x", "G000"), "_x");
    assert.equal(encodedCharacters("Hi_X0041_"), "Hi_x005F_X0041_");
    assert.equal(encodedCharacters("_X", "0041"), "_x005F_X");
    assert.equal(encodedCharacters("_x0", "0"), "_x0");
    assert.equal(encodedCharacters("ab", "_x0041_"), "ab");
  });

  it(`reads back as written for generated texts (seed ${SEED})`, () => {
    const random = randomFrom(SEED);
    Array.from({ length: SAMPLES }, () => {
      const text = Array.from({ length: Math.floor(random() * LONGEST) }, () => PIECES[Math.floor(random() * PIECES.length)] ?? "").join("");
      const coded = encodedCharacters(text);
      assert.equal(decodedCharacters(coded), text, `seed ${SEED}: ${JSON.stringify(text)}`);
      const cut = Math.floor(random() * (text.length + 1));
      const [before, after] = [text.slice(0, cut), text.slice(cut)];
      assert.equal(
        decodedCharacters(`${encodedCharacters(before, after)}${encodedCharacters(after)}`),
        text,
        `seed ${SEED}: ${JSON.stringify([before, after])}`,
      );
      assert.ok([...coded].every(isXmlCharacter), `seed ${SEED}: ${JSON.stringify(text)}`);
    });
  });
});
