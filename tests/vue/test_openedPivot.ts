// Which pivot the field editor has open (#1180): the one on the sheet, at the place and anchor it was opened at,
// or none, so taking out or replacing a pivot or its sheet never hands the editor another one.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { openedAmong, type ShownPivot } from "../../src/vue/usePivotEditor.ts";

const shown = (index: number, at: string, sheet = "Report"): ShownPivot => ({ sheet, index, at, entry: { at } });
const PIVOTS = [shown(0, "B2"), shown(1, "D2"), shown(2, "F2")];

describe("openedAmong", () => {
  it("finds the pivot at the place and anchor it was opened at", () => {
    assert.deepEqual(openedAmong(PIVOTS, { sheet: "Report", index: 1, at: "D2" }), PIVOTS[1]);
  });
  it("finds it at its place when an unreadable entry before it is skipped", () => {
    assert.deepEqual(openedAmong([shown(1, "D2")], { sheet: "Report", index: 1, at: "D2" }), shown(1, "D2"));
  });
  it("has none open once an earlier pivot is taken out and another moves up to its place", () => {
    const afterRemoval = [shown(0, "D2"), shown(1, "F2")];
    assert.equal(openedAmong(afterRemoval, { sheet: "Report", index: 1, at: "D2" }), null);
  });
  it("has none open once the entry at its place is replaced, or the pivot is gone", () => {
    assert.equal(openedAmong([shown(0, "B2"), shown(1, "H9")], { sheet: "Report", index: 1, at: "D2" }), null);
    assert.equal(openedAmong([shown(0, "B2")], { sheet: "Report", index: 1, at: "D2" }), null);
    assert.equal(openedAmong([], { sheet: "Report", index: 0, at: "B2" }), null);
  });
  it("has none open once its sheet is replaced by another holding a pivot at the same place and anchor", () => {
    assert.equal(openedAmong([shown(0, "B2"), shown(1, "D2", "Other")], { sheet: "Report", index: 1, at: "D2" }), null);
  });
  it("has none open when none was opened", () => {
    assert.equal(openedAmong(PIVOTS, null), null);
  });
});
