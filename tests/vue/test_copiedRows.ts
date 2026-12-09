import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { rowsACopyLeavesOut } from "../../src/vue/copiedRows.js";
import { rangeAsTsv } from "../../src/vue/copyRange.js";

describe("rowsACopyLeavesOut", () => {
  const hidden = new Set([1, 3]);

  it("leaves out every hidden row while a filter is on, the ones hidden by hand with the filtered ones", () => {
    assert.deepEqual([...rowsACopyLeavesOut(true, hidden)], [1, 3]);
  });

  it("leaves out none with no filter on, as Excel copies rows hidden by hand", () => {
    assert.deepEqual([...rowsACopyLeavesOut(false, hidden)], []);
    assert.deepEqual([...rowsACopyLeavesOut(false, new Set())], []);
    assert.deepEqual([...rowsACopyLeavesOut(true, new Set())], []);
  });

  it("decides what the copied text holds", () => {
    const texts = [["h"], ["a"], ["b"], ["c"]];
    const range = { top: 0, left: 0, bottom: 3, right: 0 };
    assert.equal(rangeAsTsv(texts, range, rowsACopyLeavesOut(false, hidden)), "h\na\nb\nc");
    assert.equal(rangeAsTsv(texts, range, rowsACopyLeavesOut(true, hidden)), "h\nb");
  });
});
