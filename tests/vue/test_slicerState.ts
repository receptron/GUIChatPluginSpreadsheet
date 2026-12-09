import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { MAX_SLICER_BUTTONS, slicerButtons, slicerClick } from "../../src/vue/slicerState.js";

const values = ["East", "North", "West", ""];

describe("slicerClick", () => {
  it("shows only the value clicked", () => {
    assert.deepEqual([...slicerClick(values, new Set(), "West", false)], ["East", "North", ""]);
    assert.deepEqual([...slicerClick(values, new Set(["West"]), "West", false)], ["East", "North", ""]);
  });

  it("adds or takes away a value with Ctrl/Cmd, showing every value once none would show", () => {
    const onlyWest = slicerClick(values, new Set(), "West", false);
    assert.deepEqual([...slicerClick(values, onlyWest, "East", true)].toSorted(), ["", "North"]);
    assert.deepEqual([...slicerClick(values, onlyWest, "West", true)], []);
    assert.deepEqual([...slicerClick(values, new Set(), "North", true)], ["North"]);
  });
});

describe("slicerButtons", () => {
  it("marks the values that show, and lists at most the slicer's share", () => {
    assert.deepEqual(slicerButtons(values, new Set(["North"])), [
      { text: "East", shown: true },
      { text: "North", shown: false },
      { text: "West", shown: true },
      { text: "", shown: true },
    ]);
    const many = Array.from({ length: MAX_SLICER_BUTTONS + 5 }, (_, index) => String(index));
    assert.equal(slicerButtons(many, new Set()).length, MAX_SLICER_BUTTONS);
  });
});
