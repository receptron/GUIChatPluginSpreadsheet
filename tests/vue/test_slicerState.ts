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
      { text: "East", shown: true, kept: false },
      { text: "North", shown: false, kept: false },
      { text: "West", shown: true, kept: false },
      { text: "", shown: true, kept: false },
    ]);
    const many = Array.from({ length: MAX_SLICER_BUTTONS + 5 }, (_, index) => String(index));
    assert.equal(slicerButtons(many, new Set()).length, MAX_SLICER_BUTTONS);
  });

  it("marks the values the column's condition keeps as kept and shown, even when the hidden texts name them", () => {
    assert.deepEqual(slicerButtons(values, new Set(["North", "West"]), new Set(["West", ""])), [
      { text: "East", shown: true, kept: false },
      { text: "North", shown: false, kept: false },
      { text: "West", shown: true, kept: true },
      { text: "", shown: true, kept: true },
    ]);
  });

  it("marks nothing kept for an empty kept set, or for kept texts the slicer does not list", () => {
    assert.deepEqual(slicerButtons(values, new Set(["North"]), new Set()), slicerButtons(values, new Set(["North"])));
    const unlisted = slicerButtons(values, new Set(["North"]), new Set(["South", "north", " West"]));
    assert.deepEqual(unlisted, slicerButtons(values, new Set(["North"])));
    const many = Array.from({ length: MAX_SLICER_BUTTONS + 1 }, (_, index) => String(index));
    const beyond = slicerButtons(many, new Set([String(MAX_SLICER_BUTTONS)]), new Set([String(MAX_SLICER_BUTTONS)]));
    assert.equal(
      beyond.some((button) => button.kept),
      false,
    );
  });

  it("lists no buttons for a column with no values, whatever is kept", () => {
    assert.deepEqual(slicerButtons([], new Set(), new Set(["West"])), []);
  });
});

// Generated columns: a kept button is shown; any other button shows exactly when its text is not hidden.
describe("slicerButtons over generated columns", () => {
  const POOL = ["", "a", "b", "c", "d", "e", "f", "g"];
  const CASES = 500;
  const SEED = 1353;
  const LCG_MULTIPLIER = 1103515245;
  const LCG_INCREMENT = 12345;
  const LCG_MODULUS = 2 ** 31;
  const PICK_CHANCE = 0.5;
  const random = (() => {
    let state = SEED;
    return () => {
      state = (state * LCG_MULTIPLIER + LCG_INCREMENT) % LCG_MODULUS;
      return state / LCG_MODULUS;
    };
  })();
  const subset = (pool: readonly string[]) => pool.filter(() => random() < PICK_CHANCE);

  it(`holds for ${CASES} columns (seed ${SEED})`, () => {
    Array.from({ length: CASES }).forEach(() => {
      const column = subset(POOL);
      const hidden = new Set(subset(POOL));
      const kept = new Set(subset(POOL));
      const buttons = slicerButtons(column, hidden, kept);
      assert.deepEqual(
        buttons.map(({ text }) => text),
        column,
      );
      buttons.forEach(({ text, shown, kept: isKept }) => {
        assert.equal(isKept, kept.has(text), text);
        assert.equal(shown, isKept || !hidden.has(text), text);
      });
    });
  });
});
