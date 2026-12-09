import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { movedFormula, ruleFormulaOf, valueText } from "../../src/core/ruleFormula.js";
import { quotedSheetName } from "../../src/engine/sheetNameQuoting.ts";
import { pick, seededRandom } from "../engine/seededRandom.ts";
import { ruleFormulaCase, ruleOffset } from "./ruleFormulaGenerator.ts";

// Rerun a generated failure with RULE_FORMULA_SEED=<seed>.
const SEED = Number(process.env["RULE_FORMULA_SEED"] ?? Date.now() % 1_000_000);
const GENERATED_CASES = 3000;
const RULE_SHEETS = ["S", "My Sheet", "it's", "Data"];

describe("movedFormula", () => {
  it("moves relative parts by the cell's distance from the top-left and keeps $ parts, as Excel does", () => {
    assert.equal(movedFormula("=$C2>100", { rows: 1, cols: 3 }, "S"), "=S!$C3>100");
    assert.equal(movedFormula("=A1+$A1+A$1+$A$1", { rows: 2, cols: 1 }, "S"), "=S!B3+S!$A3+S!B$1+S!$A$1");
    assert.equal(movedFormula("=SUM(B2:B4)>AVERAGE($B$2:$B$9)", { rows: 1, cols: 0 }, "S"), "=SUM(S!B3:B5)>AVERAGE(S!$B$2:$B$9)");
    assert.equal(movedFormula("=COUNTIF(A:A,A2)>1", { rows: 3, cols: 1 }, "S"), "=COUNTIF(S!B:B,S!B5)>1");
    assert.equal(movedFormula("=SUM(2:2)", { rows: 1, cols: 0 }, "S"), "=SUM(S!3:3)");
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
    assert.equal(movedFormula("=SUM(A1:B2)", { rows: -1, cols: 0 }, "S"), "=SUM(#REF!)");
    assert.equal(movedFormula("=Data!A1:B2>0", { rows: 0, cols: -1 }, "S"), "=Data!#REF!>0");
  });

  it("moves a 3-D reference's cell and keeps its span of sheets", () => {
    assert.equal(movedFormula("=Jan:Mar!A1>0", { rows: 1, cols: 1 }, "S"), "=Jan:Mar!B2>0");
    assert.equal(movedFormula("=SUM(Jan:Mar!A1:B2)>A1", { rows: 1, cols: 0 }, "S"), "=SUM(Jan:Mar!A2:B3)>S!A2");
  });

  it("leaves a table's column names alone and moves another workbook's cells", () => {
    assert.equal(movedFormula("=Table1[A1]>0", { rows: 1, cols: 1 }, "S"), "=Table1[A1]>0");
    assert.equal(movedFormula("=SUM(Table1[[#This Row],[B2]])>A1", { rows: 1, cols: 1 }, "S"), "=SUM(Table1[[#This Row],[B2]])>S!B2");
    assert.equal(movedFormula("=[1]Data!A1>0", { rows: 1, cols: 1 }, "S"), "=[1]Data!B2>0");
  });

  it("reads a range written with spaces round its colon", () => {
    assert.equal(movedFormula("=SUM(A : A)>0", { rows: 1, cols: 1 }, "S"), "=SUM(S!B : B)>0");
    assert.equal(movedFormula("=Data!A1 : B2>0", { rows: 1, cols: 0 }, "S"), "=Data!A2 : B3>0");
  });

  it(`copies generated formulas as Excel does (seed ${SEED})`, () => {
    const random = seededRandom(SEED);
    Array.from({ length: GENERATED_CASES }).forEach(() => {
      const formula = ruleFormulaCase(random);
      const offset = ruleOffset(random);
      const sheet = pick(random, RULE_SHEETS);
      const context = `seed ${SEED}: =${formula.written} by ${JSON.stringify(offset)} on ${sheet}`;
      assert.equal(movedFormula(`=${formula.written}`, offset, sheet), `=${formula.expected(offset, `${quotedSheetName(sheet)}!`)}`, context);
    });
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
