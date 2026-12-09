// What the column filter menu does to a column holding a condition: a tick edits the list beside the condition (a row
// shows when its text is listed or its value meets the condition), and Apply replaces a plain list.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { meetsCondition, CONDITION_OPERATORS, type ViewCondition } from "../../src/core/filterCondition.ts";
import { conditionOfDraft, draftOf, type ConditionDraft, textsMeeting, tickedUnderCondition, withAppliedCondition } from "../../src/vue/filterConditionEdit.ts";
import { rowsHiddenByFilters } from "../../src/core/filterViewRows.ts";
import { seededRandom, pick } from "../engine/seededRandom.ts";

const OVER_20: ViewCondition = { first: { operator: ">", value: "20" }, second: null };
const VALUES = [["N"], [5], [25], [45], [""], ["x"]];
const TEXTS = [["N"], ["5"], ["25"], ["45"], [""], ["x"]];

describe("textsMeeting", () => {
  it("lists the texts of the data rows whose value meets the condition, never the header's", () => {
    assert.deepEqual(textsMeeting(OVER_20, 0, VALUES, TEXTS), new Set(["25", "45"]));
    assert.deepEqual(textsMeeting({ first: { operator: "<>", value: "5" }, second: null }, 0, VALUES, TEXTS), new Set(["25", "45", "", "x"]));
  });

  it("is empty for no rows, a column past the rows, or a condition no row meets", () => {
    assert.deepEqual(textsMeeting(OVER_20, 0, [], []), new Set());
    assert.deepEqual(textsMeeting(OVER_20, 0, [["N"]], [["N"]]), new Set());
    assert.deepEqual(textsMeeting(OVER_20, 3, VALUES, TEXTS), new Set());
    assert.deepEqual(textsMeeting({ first: { operator: ">", value: "100" }, second: null }, 0, VALUES, TEXTS), new Set());
  });
});

describe("tickedUnderCondition", () => {
  const filter = { col: 0, shown: ["x", "gone"], condition: OVER_20 };
  const columnTexts = ["5", "25", "45", "", "x"];
  const met = new Set(["25", "45"]);

  it("keeps the condition and lists each shown text the condition does not keep", () => {
    assert.deepEqual(tickedUnderCondition(filter, new Set(["x"]), columnTexts, met), { col: 0, shown: ["gone", "5", ""], condition: OVER_20 });
  });

  it("never lists a text the condition keeps, so hiding one changes nothing", () => {
    assert.deepEqual(tickedUnderCondition(filter, new Set(["5", "", "25"]), columnTexts, met).shown, ["gone", "x"]);
  });

  it("keeps a listed text the column no longer shows, once", () => {
    assert.deepEqual(tickedUnderCondition({ ...filter, shown: ["gone", "gone"] }, new Set(columnTexts), columnTexts, met).shown, ["gone"]);
    assert.deepEqual(tickedUnderCondition({ ...filter, shown: [] }, new Set(), [], new Set()).shown, []);
  });

  it("shows exactly the rows the menu leaves ticked, and those meeting the condition, for generated ticks", () => {
    const seed = 1345;
    const random = seededRandom(seed);
    const words = ["1", "5", "25", "45", "", "a", "b"];
    Array.from({ length: 200 }).forEach((_case, index) => {
      const values = [["N"], ...Array.from({ length: 1 + Math.floor(random() * 8) }, () => [pick(random, words)])].map(([text]) => [
        text === "" || Number.isNaN(Number(text)) ? text : Number(text),
      ]);
      const texts = values.map(([value]) => [String(value)]);
      const condition: ViewCondition = { first: { operator: pick(random, CONDITION_OPERATORS), value: pick(random, words) }, second: null };
      const listed = [...new Set(texts.slice(1).map(([text]) => text ?? ""))];
      const hidden = new Set(listed.filter(() => random() < 0.5));
      const ticked = tickedUnderCondition({ col: 0, shown: [], condition }, hidden, listed, textsMeeting(condition, 0, values, texts));
      const hiddenRows = rowsHiddenByFilters(texts, [ticked], values);
      const dataRows = texts.map((_row, row) => row).slice(1);
      const shownRows = dataRows.filter((row) => !hiddenRows.has(row));
      const expected = dataRows.filter((row) => !hidden.has(texts[row]?.[0] ?? "") || meetsCondition(condition, values[row]?.[0]));
      assert.deepEqual(shownRows, expected, `seed ${seed}, case ${index}`);
    });
  });
});

describe("withAppliedCondition", () => {
  const OVER_30: ViewCondition = { first: { operator: ">", value: "30" }, second: null };

  it("replaces a plain list, or none, by no listed value", () => {
    assert.deepEqual(withAppliedCondition(null, 2, OVER_30), { col: 2, shown: [], condition: OVER_30 });
    assert.deepEqual(withAppliedCondition({ col: 2, shown: ["a"] }, 2, OVER_30), { col: 2, shown: [], condition: OVER_30 });
  });

  it("keeps the list of a column that held a condition", () => {
    assert.deepEqual(withAppliedCondition({ col: 2, shown: ["a"], condition: OVER_20 }, 2, OVER_30), { col: 2, shown: ["a"], condition: OVER_30 });
  });
});

describe("the condition editor's fields", () => {
  it("show a condition and read back as it, with or without a second test", () => {
    const both: ViewCondition = { first: { operator: ">=", value: "1" }, second: { join: "or", test: { operator: "<>", value: "a*" } } };
    [OVER_20, both].forEach((condition) => assert.deepEqual(conditionOfDraft(draftOf(condition)), condition));
    assert.deepEqual(draftOf(both), { operator: ">=", value: "1", join: "or", secondOperator: "<>", secondValue: "a*" });
  });

  it("start blank for no condition, and drop the second test's fields while no join is chosen", () => {
    assert.deepEqual(draftOf(null), { operator: "=", value: "", join: null, secondOperator: "=", secondValue: "" });
    const draft: ConditionDraft = { operator: "<", value: "3", join: null, secondOperator: ">", secondValue: "9" };
    assert.deepEqual(conditionOfDraft(draft), { first: { operator: "<", value: "3" }, second: null });
  });
});
