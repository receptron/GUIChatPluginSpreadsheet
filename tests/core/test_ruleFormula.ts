import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { movedFormula, ruleFormulaOf, valueText } from "../../src/core/ruleFormula.js";

describe("movedFormula", () => {
  it("moves relative parts by the cell's distance from the top-left and keeps $ parts, as Excel does", () => {
    assert.equal(movedFormula("=$C2>100", { rows: 1, cols: 3 }, "S"), "=S!$C3>100");
    assert.equal(movedFormula("=A1+$A1+A$1+$A$1", { rows: 2, cols: 1 }, "S"), "=S!B3+S!$A3+S!B$1+S!$A$1");
    assert.equal(movedFormula("=SUM(B2:B4)>AVERAGE($B$2:$B$9)", { rows: 1, cols: 0 }, "S"), "=SUM(S!B3:B5)>AVERAGE(S!$B$2:$B$9)");
    assert.equal(movedFormula("=COUNTIF(A:A,A2)>1", { rows: 3, cols: 1 }, "S"), "=COUNTIF(S!B:B,S!B5)>1");
    assert.equal(movedFormula("=SUM(2:2)", { rows: 1, cols: 0 }, "S"), "=SUM(S!3:3)");
    assert.equal(movedFormula("=Jan:Mar!A2>A2", { rows: 1, cols: 0 }, "S"), "=Jan:Mar!A3>S!A3");
    assert.equal(movedFormula("=SUM(A:B)+Jan:Mar!B1", { rows: 0, cols: 1 }, "S"), "=SUM(S!B:C)+Jan:Mar!C1");
    assert.equal(movedFormula("=Table1[A1]>A1", { rows: 1, cols: 0 }, "S"), "=Table1[A1]>S!A2");
    assert.equal(movedFormula("=SUM(Table1[[A1]:[B2]])+B2", { rows: 1, cols: 1 }, "S"), "=SUM(Table1[[A1]:[B2]])+S!C3");
  });

  it("puts each bare reference on the rule's sheet, quoting a name that needs it, and leaves a qualified one on its sheet", () => {
    assert.equal(movedFormula("=A1>Other!B1", { rows: 1, cols: 0 }, "My Sheet"), "='My Sheet'!A2>Other!B2");
    assert.equal(movedFormula("=A1>'Q 1'!$B$1", { rows: 1, cols: 0 }, "S"), "=S!A2>'Q 1'!$B$1");
  });

  it("leaves function names, text, numbers and names alone", () => {
    assert.equal(movedFormula('=LOG10(A1)&"B2"', { rows: 1, cols: 1 }, "S"), '=LOG10(S!B2)&"B2"');
    assert.equal(movedFormula("=ISBLANK(A1)", { rows: 0, cols: 0 }, "S"), "=ISBLANK(S!A1)");
    assert.equal(movedFormula("=ROW()=3", { rows: 5, cols: 5 }, "S"), "=ROW()=3");
  });

  it("gives #REF! for a part moved off the grid, and reads a formula written without =", () => {
    assert.equal(movedFormula("=A1", { rows: -1, cols: 0 }, "S"), "=#REF!");
    assert.equal(movedFormula("=XFD1", { rows: 0, cols: 1 }, "S"), "=#REF!");
    assert.equal(movedFormula("B2>0", { rows: 1, cols: 0 }, "S"), "=S!B3>0");
  });
});

describe("ruleFormulaOf", () => {
  it("writes cell-value and text rules as the formulas Excel stores for them", () => {
    assert.equal(ruleFormulaOf({ type: "cellValue", operator: ">=", value: 5 }, "B2"), "=B2>=5");
    assert.equal(ruleFormulaOf({ type: "cellValue", operator: "=", value: 'say "hi"' }, "B2"), '=B2="say ""hi"""');
    assert.equal(ruleFormulaOf({ type: "cellValue", operator: "<>", value: "=$D$1*2" }, "B2"), "=B2<>($D$1*2)");
    assert.equal(ruleFormulaOf({ type: "cellValue", operator: "between", value: 1, value2: 9 }, "B2"), "=OR(AND(B2>=1,B2<=9),AND(B2>=9,B2<=1))");
    assert.equal(ruleFormulaOf({ type: "cellValue", operator: "notBetween", value: 1, value2: 9 }, "B2"), "=NOT(OR(AND(B2>=1,B2<=9),AND(B2>=9,B2<=1)))");
    assert.equal(ruleFormulaOf({ type: "containsText", text: 'a"b' }, "A2"), '=NOT(ISERROR(SEARCH("a""b",A2)))');
    assert.equal(ruleFormulaOf({ type: "formula", formula: "=$D2>$C2" }, "A2"), "=$D2>$C2");
  });

  it("has no formula for a rule that reads its whole range", () => {
    assert.equal(ruleFormulaOf({ type: "top", rank: 3, percent: false }, "A1"), null);
    assert.equal(ruleFormulaOf({ type: "unique" }, "A1"), null);
  });

  it("writes a value as a number, quoted text, or a bracketed formula", () => {
    assert.equal(valueText(-1.5), "-1.5");
    assert.equal(valueText(""), '""');
    assert.equal(valueText("=A1"), "(A1)");
  });
});
