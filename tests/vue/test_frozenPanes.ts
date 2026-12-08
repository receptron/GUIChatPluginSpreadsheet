import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { frozenCount, pinnedLayer, stickyOffsets } from "../../src/vue/frozenPanes.js";

describe("frozenCount", () => {
  it("counts the drawn indexes from the first that are frozen, stopping at the first that is not", () => {
    assert.equal(frozenCount([0, 1, 2, 3], 2), 2);
    assert.equal(frozenCount([0, 2, 3], 2), 1);
    assert.equal(frozenCount([0, 1], 5), 2);
    assert.equal(frozenCount([3, 0, 1], 2), 0);
    assert.equal(frozenCount([], 2), 0);
    assert.equal(frozenCount([0, 1], 0), 0);
  });
});

describe("stickyOffsets", () => {
  it("sticks each after the start and the sizes before it", () => {
    assert.deepEqual(stickyOffsets([30, 20, 25.5], 24), [24, 54, 74]);
    assert.deepEqual(stickyOffsets([], 24), []);
  });
});

describe("pinnedLayer", () => {
  it("draws a cell pinned both ways over one pinned to the top, over one pinned to the left", () => {
    assert.deepEqual([pinnedLayer(true, true), pinnedLayer(true, false), pinnedLayer(false, true), pinnedLayer(false, false)], [3, 2, 1, 0]);
  });
});
