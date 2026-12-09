// The case a word was written in, kept when a fill writes another name.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { inLetterCase, letterCaseOf } from "../../src/vue/letterCase.ts";

describe("letterCaseOf", () => {
  it("reads all capitals, all small letters, or as listed", () => {
    assert.equal(letterCaseOf("MON"), "upper");
    assert.equal(letterCaseOf("mon"), "lower");
    assert.equal(letterCaseOf("Mon"), "asListed");
    assert.equal(letterCaseOf("mOn"), "asListed");
  });

  it("reads a single capital, no letters, or nothing as listed", () => {
    ["Q", "", "12", "-"].forEach((word) => assert.equal(letterCaseOf(word), "asListed", word));
  });
});

describe("inLetterCase", () => {
  it("writes a word in the case read", () => {
    assert.equal(inLetterCase("Tue", "upper"), "TUE");
    assert.equal(inLetterCase("Tue", "lower"), "tue");
    assert.equal(inLetterCase("Tue", "asListed"), "Tue");
    assert.equal(inLetterCase("", "upper"), "");
  });
});
