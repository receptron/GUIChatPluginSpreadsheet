import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import { readValidations, type DataValidation } from "../../src/core/dataValidation.js";
import { asSentence, chosenCell, chosenIndex, editorControl, INVALID_ATTRIBUTE, shownValue } from "../../src/vue/validationEditor.js";
import { withMarkedCells } from "../../src/vue/markedCells.js";
import { withErrorMarks } from "../../src/vue/errorCells.js";
import { TABLE_ID, withHeadings } from "../../src/vue/sheetHeadings.js";

const ruleOf = (raw: unknown): DataValidation => {
  const rule = readValidations([raw], 5).validations[0];
  if (!rule) throw new Error("no rule read");
  return rule;
};

describe("editorControl", () => {
  it("offers a dropdown for a list with choices, a checkbox for a checkbox, and the text fields otherwise", () => {
    const list = ruleOf({ range: "A1", type: "list", values: ["a"] });
    assert.deepEqual(editorControl(list, ["a", 2]), { kind: "list", choices: ["a", 2] });
    assert.deepEqual(editorControl(list, []), { kind: "fields" });
    assert.deepEqual(editorControl(ruleOf({ range: "A1", type: "checkbox" }), []), { kind: "checkbox" });
    assert.deepEqual(editorControl(ruleOf({ range: "A1", type: "decimal", value: 0, value2: 1 }), ["a"]), { kind: "fields" });
    assert.deepEqual(editorControl(null, ["a"]), { kind: "fields" });
  });
});

describe("chosenCell, chosenIndex and shownValue", () => {
  it("saves a choice as the value itself, keeping the cell's format", () => {
    assert.deepEqual(chosenCell("Low", ""), { v: "Low" });
    assert.deepEqual(chosenCell(2, "0.00"), { v: 2, f: "0.00" });
    assert.deepEqual(chosenCell(false, ""), { v: false });
  });

  it("finds the stored value among the choices as the list compares, case aside", () => {
    assert.equal(chosenIndex(["Low", "High", 2], "high"), 1);
    assert.equal(chosenIndex(["Low", "High", 2], 2), 2);
    assert.equal(chosenIndex(["Low", "High", 2], "2"), -1);
    assert.equal(chosenIndex(["Low"], ""), -1);
    assert.equal(chosenIndex([], "Low"), -1);
  });

  it("shows a formula's calculated value as the cell's choice, and nothing for a blank cell", () => {
    assert.equal(chosenIndex([1, 2], shownValue("=1", 1)), 0);
    assert.equal(shownValue("=TRUE()", true), true);
    assert.equal(shownValue("Low", "Low"), "Low");
    assert.equal(shownValue(null, 0), undefined);
    assert.equal(shownValue(undefined, 0), undefined);
    assert.equal(shownValue("", ""), undefined);
    assert.equal(chosenIndex([0, 1], shownValue(null, 0)), -1);
  });
});

describe("asSentence", () => {
  it("adds a stop only where the text has none", () => {
    assert.equal(asSentence("A rate from 0% to 100%"), "A rate from 0% to 100%.");
    assert.equal(asSentence("Pick one. "), "Pick one.");
    assert.equal(asSentence("Really?"), "Really?");
    assert.equal(asSentence("0から1の値です。"), "0から1の値です。");
    assert.equal(asSentence(""), "");
  });
});

const table = (): string =>
  withHeadings(XLSX.utils.sheet_to_html({ A1: { t: "n", v: 1 }, B1: { t: "s", v: "x" }, "!ref": "A1:B1" }, { id: TABLE_ID, editable: false }));
const tagOf = (html: string, ref: string): string => new RegExp(`<td\\b[^>]*\\bid="${TABLE_ID}-${ref}"[^>]*>`).exec(html)?.[0] ?? "";

describe("withMarkedCells", () => {
  it("marks a cell with the attribute given and its reason in the tooltip, after an error's", () => {
    const withError = withErrorMarks(table(), [{ coord: { row: 0, col: 0 }, title: "#N/A" }]);
    const marked = withMarkedCells(withError, INVALID_ATTRIBUTE, new Map([[`${TABLE_ID}-A1`, "Not one of Low, High"]]));
    assert.match(tagOf(marked, "A1"), /^<td data-invalid="" .*title="#N\/A\n\nNot one of Low, High"/);
    assert.doesNotMatch(tagOf(marked, "B1"), /data-invalid/);
  });

  it("stacks two marks on one cell, each line in the tooltip", () => {
    const once = withMarkedCells(table(), "data-note", new Map([[`${TABLE_ID}-B1`, "A note"]]));
    const twice = withMarkedCells(once, INVALID_ATTRIBUTE, new Map([[`${TABLE_ID}-B1`, "Refused"]]));
    assert.match(tagOf(twice, "B1"), /^<td data-invalid="" data-note="" .*title="A note\n\nRefused"/);
  });
});
