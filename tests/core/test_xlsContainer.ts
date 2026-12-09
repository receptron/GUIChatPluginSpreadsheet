import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { isMarkup, MARKUP_LOOKAHEAD_BYTES, xlsContainerProblem } from "../../src/core/xlsContainer.js";

const text = (value: string): Uint8Array => new TextEncoder().encode(value);
const utf16 = (value: string, mark: number[]): Uint8Array => Uint8Array.from([...mark, ...[...value].flatMap((char) => [char.charCodeAt(0), 0])]);

describe("isMarkup: a file of HTML or XML text", () => {
  it("finds a tag first, after a byte order mark, whitespace, or UTF-16's zero bytes", () => {
    assert.equal(isMarkup(text("<html>")), true);
    assert.equal(isMarkup(text("﻿\r\n\t <?xml version='1.0'?>")), true);
    assert.equal(isMarkup(utf16("  <table>", [0xff, 0xfe])), true);
    assert.equal(isMarkup(Uint8Array.from([0xfe, 0xff, 0, 0x3c, 0, 0x68])), true);
  });

  it("finds none in text that starts otherwise, in empty bytes, or with the tag past the lookahead", () => {
    assert.equal(isMarkup(text("a,b\n<1>")), false);
    assert.equal(isMarkup(new Uint8Array()), false);
    assert.equal(isMarkup(text(" ".repeat(MARKUP_LOOKAHEAD_BYTES) + "<html>")), false);
    assert.equal(isMarkup(Uint8Array.from([0xd0, 0xcf, 0x3c])), false);
  });
});

describe("xlsContainerProblem: what a file named .xls is", () => {
  it("accepts a compound file and names what else it is", () => {
    assert.equal(xlsContainerProblem(Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0])), null);
    assert.match(xlsContainerProblem(text("<html>")) ?? "", /web page or XML file/);
    assert.match(xlsContainerProblem(Uint8Array.from([0x50, 0x4b, 0x03, 0x04, 0])) ?? "", /zip package/);
    assert.match(xlsContainerProblem(Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0])) ?? "", /not an OLE compound file/);
    assert.match(xlsContainerProblem(new Uint8Array()) ?? "", /not an OLE compound file/);
  });
});
