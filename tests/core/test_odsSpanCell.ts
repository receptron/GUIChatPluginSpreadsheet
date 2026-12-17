import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { isSpanCell, type ReferenceEnd } from "../../src/core/odsSpanCell.js";

const end = (sheet: string | null, address: string): ReferenceEnd => ({ sheet, address });

describe("isSpanCell: a range that is one cell on a span of sheets", () => {
  it("is the same cell at both ends, on two sheets", () => {
    assert.equal(isSpanCell(end("Data", "C2"), end("Other", "C2")), true);
    assert.equal(isSpanCell(end("FALSE", "$C$2"), end("My Sheet", "$C$2")), true);
    assert.equal(isSpanCell(end("Data", "XFD1048576"), end("Other", "XFD1048576")), true);
  });

  it("is not a range on one sheet, or on the formula's own sheet", () => {
    assert.equal(isSpanCell(end("Data", "C2"), end("Data", "C2")), false);
    assert.equal(isSpanCell(end("Data", "C2"), end("data", "C2")), false);
    assert.equal(isSpanCell(end(null, "C2"), end(null, "C2")), false);
    assert.equal(isSpanCell(end("Data", "C2"), end(null, "C2")), false);
    assert.equal(isSpanCell(end(null, "C2"), end("Data", "C2")), false);
  });

  it("is not two different corners, nor the same cell anchored otherwise", () => {
    assert.equal(isSpanCell(end("Data", "C2"), end("Other", "D3")), false);
    assert.equal(isSpanCell(end("Data", "$C$2"), end("Other", "C2")), false);
    assert.equal(isSpanCell(end("Data", "C2"), end("Other", "C$2")), false);
  });

  it("is not a whole column or row, which Excel cannot write with one end", () => {
    assert.equal(isSpanCell(end("Data", "A"), end("Other", "A")), false);
    assert.equal(isSpanCell(end("Data", "$3"), end("Other", "$3")), false);
    assert.equal(isSpanCell(end("Data", ""), end("Other", "")), false);
  });
});
