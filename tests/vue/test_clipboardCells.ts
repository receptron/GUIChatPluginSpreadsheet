// The cells of a table Excel or Google Sheets put on the clipboard.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { classFormats, clipboardBlock, cssUnescaped, msoNumberFormat, pastedValueOf, placedValue } from "../../src/vue/clipboardCells.ts";
import { EXCEL_FRAGMENT, SHEETS_FRAGMENT } from "./clipboardFragments.ts";

const LIMIT = 1000;
const cell = (attributes: Record<string, string>, text: string) => ({ attributes: new Map(Object.entries(attributes)), text });
const NO_CLASSES = new Map<string, string>();

describe("clipboardBlock", () => {
  it("pastes Excel's raw numbers in their formats, logicals, text kept as text, merged and empty cells", () => {
    assert.deepEqual(clipboardBlock(EXCEL_FRAGMENT, LIMIT), {
      rows: [
        [{ v: 45672, f: "m/d/yyyy" }, { v: 1234.5678, f: '"$"#,##0.00' }, { v: 0.125, f: "0.00%" }, "007"],
        [true, 3, "Merged & wide", null],
        ["line one\nline two", '="=not a formula"', null, "spaced out"],
      ],
      cellCount: 12,
    });
  });

  it("pastes Sheets' values in their formats, text kept as text, a formula as its R1C1 text beside its value", () => {
    assert.deepEqual(clipboardBlock(SHEETS_FRAGMENT, LIMIT), {
      rows: [
        [{ v: 1234.5678, f: "#,##0.00" }, "007"],
        [true, { r1c1: "=R[-1]C[-1]*2", value: 4, format: null }],
      ],
      cellCount: 4,
    });
  });

  it("reads a plain web table's text as the text paste reads it", () => {
    assert.deepEqual(clipboardBlock("<table><tr><td>1.5</td><td>TRUE</td><td>=A1</td><td>x</td></tr></table>", LIMIT)?.rows, [[1.5, true, "=A1", "x"]]);
  });

  it("counts a block larger than the paste takes without laying out its cells", () => {
    assert.deepEqual(clipboardBlock("<table><tr><td colspan=1000>a</td></tr><tr><td>b</td></tr></table>", LIMIT), { rows: [], cellCount: 2000 });
  });

  it("is null for HTML that is not one table alone", () => {
    assert.equal(clipboardBlock("<p>text</p>", LIMIT), null);
    assert.equal(clipboardBlock("", LIMIT), null);
  });
});

describe("pastedValueOf", () => {
  it("falls back to the shown text when a raw value is missing or unreadable", () => {
    assert.equal(pastedValueOf(cell({ "x:num": "abc" }, "12"), NO_CLASSES), 12);
    assert.equal(pastedValueOf(cell({ "x:num": "" }, ""), NO_CLASSES), null);
    assert.equal(pastedValueOf(cell({ "x:bool": "maybe" }, "word"), NO_CLASSES), "word");
    assert.equal(pastedValueOf(cell({ "data-sheets-value": "{not json" }, "7"), NO_CLASSES), 7);
    assert.equal(pastedValueOf(cell({ "data-sheets-value": "[1,2]" }, "x"), NO_CLASSES), "x");
    assert.equal(pastedValueOf(cell({ "data-sheets-value": '{"1":3,"3":"12"}' }, "y"), NO_CLASSES), "y");
    assert.equal(pastedValueOf(cell({ "data-sheets-value": '{"1":9}' }, "z"), NO_CLASSES), "z");
  });

  it("reads Excel's logicals and Sheets' logicals written as numbers or booleans", () => {
    assert.equal(pastedValueOf(cell({ "x:bool": "false" }, "FALSE"), NO_CLASSES), false);
    assert.equal(pastedValueOf(cell({ "data-sheets-value": '{"1":4,"4":0}' }, "FALSE"), NO_CLASSES), false);
    assert.equal(pastedValueOf(cell({ "data-sheets-value": '{"1":4,"4":true}' }, "TRUE"), NO_CLASSES), true);
  });

  it("takes the cell's own style over its class, and its last class naming a format", () => {
    const classes = new Map([
      ["a", "0.0"],
      ["b", "0.000"],
    ]);
    assert.deepEqual(pastedValueOf(cell({ "x:num": "1", class: "a b" }, "1"), classes), { v: 1, f: "0.000" });
    assert.deepEqual(pastedValueOf(cell({ "x:num": "1", class: "a", style: "mso-number-format:Fixed" }, "1"), classes), { v: 1, f: "0.00" });
    assert.deepEqual(pastedValueOf(cell({ "x:num": "1", class: "zz" }, "1"), classes), 1);
    assert.equal(pastedValueOf(cell({ "x:num": "1", class: "a", style: "mso-number-format:General" }, "1"), classes), 1);
    assert.equal(pastedValueOf(cell({ "x:num": "1", class: "a", "data-sheets-numberformat": '{"1":1,"2":"General"}' }, "1"), classes), 1);
    assert.equal(pastedValueOf(cell({ "x:num": "1", class: "a g" }, "1"), new Map([...classes, ["g", null]])), 1);
  });

  it("keeps a format off what is not a number, and a cell formatted as text as its shown text", () => {
    assert.equal(pastedValueOf(cell({ style: "mso-number-format:Percent" }, "n/a"), NO_CLASSES), "n/a");
    assert.equal(pastedValueOf(cell({ "x:num": "5", style: 'mso-number-format:"\\@"' }, "005"), NO_CLASSES), "005");
    assert.equal(pastedValueOf(cell({ "data-sheets-numberformat": '{"1":1,"2":"General"}', "x:num": "5" }, "5"), NO_CLASSES), 5);
  });
});

describe("pastedValueOf: formulas", () => {
  const percent = '{"1":2,"2":"0%"}';

  it("carries a Sheets formula with its value and its format", () => {
    assert.deepEqual(pastedValueOf(cell({ "data-sheets-value": '{"1":3,"3":0.5}', "data-sheets-formula": "=R[-1]C/2" }, "0.5"), NO_CLASSES), {
      r1c1: "=R[-1]C/2",
      value: 0.5,
      format: null,
    });
    const formatted = cell({ "data-sheets-value": '{"1":3,"3":0.5}', "data-sheets-numberformat": percent, "data-sheets-formula": "=RC[1]" }, "50%");
    assert.deepEqual(pastedValueOf(formatted, NO_CLASSES), { r1c1: "=RC[1]", value: { v: 0.5, f: "0%" }, format: "0%" });
  });

  it("pastes the value for a formula attribute that writes no formula, and for Excel's x:fmla", () => {
    assert.equal(pastedValueOf(cell({ "data-sheets-value": '{"1":3,"3":2}', "data-sheets-formula": "" }, "2"), NO_CLASSES), 2);
    assert.equal(pastedValueOf(cell({ "data-sheets-value": '{"1":3,"3":2}', "data-sheets-formula": "R1C1" }, "2"), NO_CLASSES), 2);
    assert.equal(pastedValueOf(cell({ "x:num": "3", "x:fmla": "=A1+1" }, "3"), NO_CLASSES), 3);
  });
});

const formula = (r1c1: string, format: string | null = null) => ({ r1c1, value: 9, format });

describe("placedValue", () => {
  it("writes a Sheets formula for the cell it lands on, in its format", () => {
    assert.equal(placedValue(formula("=R[-1]C[-1]*2"), { row: 6, col: 3 }), "=C6*2");
    assert.equal(placedValue(formula("=SUM(R1C1:R[-1]C)"), { row: 2, col: 0 }), "=SUM($A$1:A2)");
    assert.deepEqual(placedValue(formula("=RC[1]", "0%"), { row: 0, col: 0 }), { v: "=B1", f: "0%" });
  });

  it("writes #REF! where a reference lands off the grid, as a pasted formula's does", () => {
    assert.equal(placedValue(formula("=R[-1]C+1"), { row: 0, col: 0 }), "=#REF!+1");
  });

  it("writes the value when the formula names a reference no cell holds", () => {
    assert.equal(placedValue(formula("=R0C1"), { row: 4, col: 4 }), 9);
    assert.deepEqual(placedValue({ r1c1: "=C0", value: { v: 1, f: "0.0" }, format: "0.0" }, { row: 0, col: 0 }), { v: 1, f: "0.0" });
  });

  it("passes every other value through", () => {
    [null, 1, "x", true, "=A1", { v: 2, f: "0.0" }].forEach((value) => assert.deepEqual(placedValue(value, { row: 3, col: 3 }), value));
  });
});

describe("msoNumberFormat", () => {
  it("reads quoted, single-quoted and bare formats, escapes decoded, Excel's named formats as codes", () => {
    assert.equal(msoNumberFormat('mso-number-format:"\\#\\,\\#\\#0\\.00"'), "#,##0.00");
    assert.equal(msoNumberFormat("mso-number-format:'0\\.0%'"), "0.0%");
    assert.equal(msoNumberFormat("color:red; MSO-NUMBER-FORMAT: Short Date ; x:y"), "m/d/yyyy");
    assert.equal(msoNumberFormat('mso-number-format:"Long Time"'), "h:mm:ss AM/PM");
  });

  it("is null for General or an empty format, undefined when none is declared", () => {
    ["mso-number-format:General", 'mso-number-format:""'].forEach((css) => assert.equal(msoNumberFormat(css), null, css));
    ["color:red", ""].forEach((css) => assert.equal(msoNumberFormat(css), undefined, css));
  });
});

describe("msoNumberFormat cascade", () => {
  it("takes the last declaration, in a style and in a class rule", () => {
    assert.equal(msoNumberFormat("mso-number-format:0.0;mso-number-format:0.00"), "0.00");
    assert.deepEqual([...classFormats(".a {mso-number-format:0.0; mso-number-format:General}")], [["a", null]]);
  });

  it("leaves out comments, in a style sheet and in a style, a quoted /* kept", () => {
    assert.deepEqual([...classFormats('/* .x {mso-number-format:"0.00";} */ .y {mso-number-format:/*c*/"0"} /* open')], [["y", "0"]]);
    assert.equal(msoNumberFormat('mso-number-format:"0.0";/*mso-number-format:"0.00";*/'), "0.0");
    assert.equal(msoNumberFormat('mso-number-format:"0 /* x */"'), "0 /* x */");
    assert.equal(msoNumberFormat("mso-number-format:0/0"), "0/0");
  });
});

describe("classFormats", () => {
  it("maps each class rule declaring a format, General as null, skipping element rules and classes declaring none", () => {
    const css = `table {mso-displayed-decimal-separator:"\\.";} .xl65 {mso-number-format:"0\\.00";} .xl66 {color:red;} .xl67 {mso-number-format:General;}`;
    assert.deepEqual(
      [...classFormats(css)],
      [
        ["xl65", "0.00"],
        ["xl67", null],
      ],
    );
    assert.deepEqual([...classFormats("")], []);
  });

  it("gives a selector list's format to each of its classes, keeps braces inside quotes, reads rules inside @media", () => {
    assert.deepEqual(
      [...classFormats('.a, td.b .c {mso-number-format:"0.00";}')],
      [
        ["a", "0.00"],
        ["c", "0.00"],
      ],
    );
    assert.deepEqual(
      [...classFormats('.x {mso-number-format:"0 {x}";} .y {mso-number-format:"0";}')],
      [
        ["x", "0 {x}"],
        ["y", "0"],
      ],
    );
    assert.deepEqual([...classFormats('@media print { .p {mso-number-format:"0%";} }')], [["p", "0%"]]);
  });

  it("reads malformed CSS without throwing: an unclosed quote, a stray brace, a rule never closed", () => {
    assert.deepEqual([...classFormats('} .a {mso-number-format:"0;} .b {mso-number-format:"0";}')], []);
    assert.deepEqual([...classFormats(".a {mso-number-format:0")], []);
    assert.deepEqual([...classFormats("{{{ }}} .a {mso-number-format:0}")], [["a", "0"]]);
    assert.deepEqual([...classFormats(".a {color:red} mso-number-format:0 }")], []);
  });
});

describe("cssUnescaped", () => {
  it("writes out hex escapes with their optional space, and escaped characters", () => {
    assert.equal(cssUnescaped("\\0022$\\0022 x\\,y\\\\"), '"$"x,y\\');
    assert.equal(cssUnescaped("\\22 a"), '"a');
  });

  it("reads an escape naming no character (zero, a surrogate, past U+10FFFF) as U+FFFD", () => {
    assert.equal(cssUnescaped("\\FFFFFF\\0 \\D800\\10FFFF"), "\uFFFD\uFFFD\uFFFD\u{10FFFF}");
    assert.equal(msoNumberFormat('mso-number-format:"\\FFFFFF"'), "\uFFFD");
  });
});
