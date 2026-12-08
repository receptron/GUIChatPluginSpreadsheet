import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { getArrowKeyOffset } from "../../src/vue/keyboardNav.js";

describe("getArrowKeyOffset", () => {
  it("ArrowUp decrements row", () => {
    assert.deepEqual(getArrowKeyOffset("ArrowUp", 3, 5), { row: 2, col: 5 });
  });

  it("ArrowDown increments row (no upper clamp — bounds check happens later)", () => {
    assert.deepEqual(getArrowKeyOffset("ArrowDown", 3, 5), { row: 4, col: 5 });
  });

  it("ArrowLeft decrements col", () => {
    assert.deepEqual(getArrowKeyOffset("ArrowLeft", 3, 5), { row: 3, col: 4 });
  });

  it("ArrowRight increments col", () => {
    assert.deepEqual(getArrowKeyOffset("ArrowRight", 3, 5), { row: 3, col: 6 });
  });

  it("ArrowUp clamps row at 0", () => {
    assert.deepEqual(getArrowKeyOffset("ArrowUp", 0, 5), { row: 0, col: 5 });
  });

  it("ArrowLeft clamps col at 0", () => {
    assert.deepEqual(getArrowKeyOffset("ArrowLeft", 3, 0), { row: 3, col: 0 });
  });

  it("returns null for non-arrow keys", () => {
    for (const key of ["Enter", "Tab", "Escape", "a", " ", "Shift"]) {
      assert.equal(getArrowKeyOffset(key, 3, 5), null, `expected null for ${JSON.stringify(key)}`);
    }
  });

  it("returns null for empty string", () => {
    assert.equal(getArrowKeyOffset("", 3, 5), null);
  });
});
