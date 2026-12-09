// OOXML's `_xHHHH_` coding of a character, read back.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { decodedCharacters } from "../../src/core/xmlCodedCharacters.ts";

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
