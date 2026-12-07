import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { MAX_LISTED_VALUES, allListedShown, listedValues, toggledValue, withListedShown } from "../../src/vue/filterChoices.js";

describe("listedValues", () => {
  const values = ["Apple", "banana", "apricot", ""];

  it("lists every value, in the order given, with no query", () => {
    assert.deepEqual(listedValues(values, ""), { listed: values, more: 0 });
  });

  it("keeps the values holding the query, ignoring case", () => {
    assert.deepEqual(listedValues(values, "AP"), { listed: ["Apple", "apricot"], more: 0 });
    assert.deepEqual(listedValues(values, "zzz"), { listed: [], more: 0 });
  });

  it("cuts a long list and says how many were cut", () => {
    assert.deepEqual(listedValues(values, "", 2), { listed: ["Apple", "banana"], more: 2 });
    assert.deepEqual(listedValues(values, "a", 1), { listed: ["Apple"], more: 2 });
    const many = Array.from({ length: MAX_LISTED_VALUES + 3 }, (_, index) => `v${index}`);
    assert.equal(listedValues(many, "").listed.length, MAX_LISTED_VALUES);
    assert.equal(listedValues(many, "").more, 3);
  });

  it("lists nothing from no values", () => {
    assert.deepEqual(listedValues([], "a"), { listed: [], more: 0 });
  });
});

describe("toggledValue", () => {
  it("hides a shown value and shows a hidden one, leaving the set it was given alone", () => {
    const hidden = new Set(["a"]);
    assert.deepEqual([...toggledValue(hidden, "b")], ["a", "b"]);
    assert.deepEqual([...toggledValue(hidden, "a")], []);
    assert.deepEqual([...toggledValue(hidden, "")], ["a", ""]);
    assert.deepEqual([...hidden], ["a"]);
  });
});

describe("allListedShown", () => {
  it("is true only when every listed value shows, and false for an empty list", () => {
    assert.equal(allListedShown(["a", "b"], new Set()), true);
    assert.equal(allListedShown(["a", "b"], new Set(["c"])), true);
    assert.equal(allListedShown(["a", "b"], new Set(["b"])), false);
    assert.equal(allListedShown([], new Set()), false);
  });
});

describe("withListedShown", () => {
  it("shows or hides the listed values only, leaving the set it was given alone", () => {
    const hidden = new Set(["a", "z"]);
    assert.deepEqual([...withListedShown(hidden, ["a", "b"], true)].toSorted(), ["z"]);
    assert.deepEqual([...withListedShown(hidden, ["a", "b"], false)].toSorted(), ["a", "b", "z"]);
    assert.deepEqual([...withListedShown(hidden, [], false)].toSorted(), ["a", "z"]);
    assert.deepEqual([...hidden].toSorted(), ["a", "z"]);
  });
});
