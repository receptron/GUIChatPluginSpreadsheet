import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { revealDelta, visibleSpan } from "../../src/vue/revealCell.js";

describe("visibleSpan", () => {
  const view = { start: 100, end: 400 };

  it("starts past the sticky headings", () => {
    assert.deepEqual(visibleSpan(view, 150, []), { start: 150, end: 400 });
    assert.deepEqual(visibleSpan(view, 80, []), { start: 100, end: 400 });
  });

  it("is cut by every area that clips the table", () => {
    assert.deepEqual(visibleSpan(view, 150, [{ start: 0, end: 300 }]), { start: 150, end: 300 });
    assert.deepEqual(
      visibleSpan(view, 150, [
        { start: 200, end: 900 },
        { start: 0, end: 350 },
      ]),
      { start: 200, end: 350 },
    );
  });
});

describe("revealDelta", () => {
  const visible = { start: 150, end: 400 };

  it("does not move for a cell already in view", () => {
    assert.equal(revealDelta(visible, { start: 150, end: 180 }), 0);
    assert.equal(revealDelta(visible, { start: 370, end: 400 }), 0);
  });

  it("moves back for a cell before the visible part", () => {
    assert.equal(revealDelta(visible, { start: 20, end: 50 }), -130);
    assert.equal(revealDelta(visible, { start: 140, end: 170 }), -10);
  });

  it("moves forward just enough for a cell past the end", () => {
    assert.equal(revealDelta(visible, { start: 390, end: 420 }), 20);
    assert.equal(revealDelta(visible, { start: 900, end: 930 }), 530);
  });

  it("shows a cell larger than the visible part from its start", () => {
    assert.equal(revealDelta(visible, { start: 300, end: 900 }), 150);
  });
});
