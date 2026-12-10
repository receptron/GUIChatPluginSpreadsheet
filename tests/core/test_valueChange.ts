// How a formula cell's result changed across an edit, the order the reply lists changes in, and the
// text of each: numbers, errors gained and lost, text and logicals, blanks, and spilled tables.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { changeOrder, changeText, isUnchanged, resultChange, sameValue, type ResultState } from "../../src/core/valueChange.js";
import { SpreadsheetError } from "../../src/engine/spreadsheet-errors.js";

const state = (value: unknown, table: unknown[][] = [[value]]): ResultState => ({ value, table });

const textOf = (before: unknown, after: unknown): string => changeText(state(before), state(after), resultChange(state(before), state(after)));

const VALUE = new SpreadsheetError("#VALUE!");
const DIV0 = new SpreadsheetError("#DIV/0!");

describe("sameValue", () => {
  it("compares errors by code, and a blank, null and empty text alike", () => {
    assert.equal(sameValue(VALUE, new SpreadsheetError("#VALUE!")), true);
    assert.equal(sameValue(VALUE, DIV0), false);
    assert.equal(sameValue(VALUE, "#VALUE!"), false, "an error is not its text");
    assert.equal(sameValue(undefined, ""), true);
    assert.equal(sameValue(null, undefined), true);
    assert.equal(sameValue("", 0), false);
    assert.equal(sameValue(undefined, 0), false);
  });

  it("does not take a number for its text or a logical for its number", () => {
    assert.equal(sameValue(1, "1"), false);
    assert.equal(sameValue(true, 1), false);
    assert.equal(sameValue(1, 1), true);
    assert.equal(sameValue("a", "a"), true);
    assert.equal(sameValue("a", "A"), false, "a change of case is a change");
  });
});

describe("resultChange", () => {
  it("gives a number's difference, and its change relative to the value before", () => {
    assert.deepEqual(resultChange(state(1000), state(1200)).value, { kind: "number", difference: 200, relative: 0.2 });
    assert.deepEqual(resultChange(state(-50), state(-25)).value, { kind: "number", difference: 25, relative: 0.5 }, "relative to the size before");
  });

  it("gives no relative change from 0", () => {
    assert.deepEqual(resultChange(state(0), state(5)).value, { kind: "number", difference: 5, relative: null });
  });

  it("names an error gained or lost, and calls one error turned into another a change", () => {
    assert.equal(resultChange(state(1), state(VALUE)).value.kind, "intoError");
    assert.equal(resultChange(state("a"), state(VALUE)).value.kind, "intoError");
    assert.equal(resultChange(state(DIV0), state(3)).value.kind, "outOfError");
    assert.equal(resultChange(state(DIV0), state(VALUE)).value.kind, "other");
    assert.equal(resultChange(state(DIV0), state(new SpreadsheetError("#DIV/0!"))).value.kind, "same");
  });

  it("calls a change of text, logical or type a change with no difference", () => {
    assert.equal(resultChange(state("a"), state("b")).value.kind, "other");
    assert.equal(resultChange(state(true), state(false)).value.kind, "other");
    assert.equal(resultChange(state(1), state("1")).value.kind, "other");
    assert.equal(resultChange(state(undefined), state(1)).value.kind, "other");
  });

  it("calls a result with no formula before it new", () => {
    assert.deepEqual(resultChange(null, state(1)), { value: { kind: "new" }, table: { kind: "same" } });
  });

  it("finds a spilled table resized, or with other values changed, apart from its top left", () => {
    const grown = resultChange(state(1, [[1], [2]]), state(1, [[1], [2], [3]]));
    assert.deepEqual(grown, { value: { kind: "same" }, table: { kind: "resized", before: { rows: 2, cols: 1 }, after: { rows: 3, cols: 1 } } });
    assert.deepEqual(resultChange(state(1, [[1, 2]]), state(1, [[1, 5]])).table, { kind: "values" });
    assert.deepEqual(resultChange(state(1, [[1, 2]]), state(9, [[9, 2]])).table, { kind: "same" }, "the top left is the value's to compare");
    assert.deepEqual(resultChange(state(1, [[1, ""]]), state(1, [[1, undefined]])).table, { kind: "same" });
    assert.equal(isUnchanged(resultChange(state(1, [[1, 2]]), state(1, [[1, 2]]))), true);
    assert.equal(isUnchanged(grown), false);
  });
});

describe("changeOrder", () => {
  it("lists errors gained or lost, then the largest relative changes, then the rest, then the unchanged", () => {
    const changes = [
      ["same", resultChange(state(1), state(1))],
      ["text", resultChange(state("a"), state("b"))],
      ["small", resultChange(state(100), state(101))],
      ["fromZero", resultChange(state(0), state(1))],
      ["large", resultChange(state(100), state(-200))],
      ["error", resultChange(state(1), state(VALUE))],
      ["table", resultChange(state(1, [[1, 2]]), state(1, [[1, 3]]))],
      ["new", resultChange(null, state(1))],
      ["fixed", resultChange(state(DIV0), state(1))],
    ] as const;
    const order = changes.toSorted((a, b) => changeOrder(a[1], b[1])).map(([name]) => name);
    assert.deepEqual(order, ["error", "fixed", "large", "small", "fromZero", "text", "table", "new", "same"]);
  });
});

describe("changeText", () => {
  it("writes a number's change with its difference and its relative change", () => {
    assert.equal(textOf(1000, 1200), ": 1000 -> 1200 (+200, +20%)");
    assert.equal(textOf(200, 150), ": 200 -> 150 (-50, -25%)");
    assert.equal(textOf(3, 4), ": 3 -> 4 (+1, +33.3%)");
    assert.equal(textOf(0, 2), ": 0 -> 2 (+2)");
  });

  it("drops the float noise of a subtraction from the difference", () => {
    assert.equal(textOf(0.1, 0.3), ": 0.1 -> 0.3 (+0.2, +200%)");
  });

  it("names an error gained or lost, and writes text and logicals as values", () => {
    assert.equal(textOf(1000, VALUE), ": 1000 -> #VALUE! (became an error)");
    assert.equal(textOf(DIV0, 4), ": #DIV/0! -> 4 (no longer an error)");
    assert.equal(textOf("a", "b"), ': "a" -> "b"');
    assert.equal(textOf(true, false), ": TRUE -> FALSE");
    assert.equal(textOf(undefined, 1), ': "" -> 1');
  });

  it("says a result stayed the same, or had no formula before", () => {
    assert.equal(textOf(11, 11), " = 11, unchanged");
    assert.equal(changeText(null, state(5), resultChange(null, state(5))), " = 5, no formula there before the edit");
  });

  it("gives a spilled table's size before and after, or says its other values changed", () => {
    const [was, is] = [state(1, [[1], [2]]), state(1, [[1], [2], [3]])];
    assert.equal(changeText(was, is, resultChange(was, is)), ": 1 -> 1, spilling 2x1 -> 3x1");
    const [before, after] = [state(1, [[1, 2]]), state(2, [[2, 5]])];
    assert.equal(changeText(before, after, resultChange(before, after)), ": 1 -> 2 (+1, +100%), other values of its spilled table changed");
  });
});
