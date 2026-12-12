// The pure readers behind opening an .xlsx file's notes, conditional formats and data validation: what each keeps
// of Excel's markup, and the rules and parts it names as not kept, malformed and oversized input included.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import "../../src/engine/functions/index.js";
import { worksheetNotes } from "../../src/core/xlsxNoteImport.js";
import { EXCEL_LIST_CHARACTERS, MAX_XLSX_VALIDATIONS_READ, worksheetValidations } from "../../src/core/xlsxValidationImport.js";
import { MAX_XLSX_CONDITIONAL_FORMATS_READ, worksheetConditionalFormats } from "../../src/core/xlsxConditionalFormatImport.js";
import { unmetered } from "../../src/engine/workMeter.js";
import { workBudget } from "./workBudget.ts";
import { differentialFormats, MAX_XLSX_DXFS } from "../../src/core/xlsxDxfImport.js";
import { DEFAULT_BAR_COLOUR } from "../../src/core/conditionalFormat.js";
import { MAX_RULE_RANGES, ORIGIN_UNSETTLED_REASON, originsAgree, rangesCut, ruleRanges } from "../../src/core/xlsxRuleRanges.js";
import { forTrials, pick } from "../engine/seededRandom.js";
import { droppedAfterRules, ruleFormulaReader, xlsxRulesNote } from "../../src/core/xlsxRulesImport.js";

const sheet = (inside: string): string => `<worksheet><sheetData/>${inside}</worksheet>`;
const validations = (inside: string): string => sheet(`<dataValidations>${inside}</dataValidations>`);
const formats = (sqref: string, rules: string): string => sheet(`<conditionalFormatting sqref="${sqref}">${rules}</conditionalFormatting>`);
const DXFS = differentialFormats(
  '<styleSheet><dxfs count="4"><dxf><fill><patternFill><bgColor rgb="FFFFC7CE"/></patternFill></fill></dxf><dxf><font><color theme="1"/></font></dxf><dxf><fill><patternFill patternType="darkDown"><fgColor rgb="FFFF0000"/><bgColor rgb="FF0000FF"/></patternFill></fill></dxf><dxf><font><b/></font><fill><gradientFill><stop position="0"><color rgb="FFFF0000"/></stop></gradientFill></fill></dxf></dxfs></styleSheet>',
);

describe("worksheetNotes", () => {
  it("reads a note, Excel's author line taken off, and a thread joined after each author", () => {
    const read = worksheetNotes({
      "!ref": "A1:C3",
      A1: { t: "n", v: 1, c: [{ a: "Ann", t: "Ann:\nFrom the report" }] },
      B2: {
        t: "z",
        c: [
          { a: "Ann", t: "Is this right?", T: true },
          { a: "Bo", t: "Yes" },
        ],
      },
      C3: { t: "z", c: [{ a: "sheetjsghost", t: "No author" }] },
    });
    assert.deepEqual(read, {
      notes: [
        { cell: "A1", text: "From the report", author: "Ann" },
        { cell: "B2", text: "Ann: Is this right?\nBo: Yes", author: "Ann" },
        { cell: "C3", text: "No author" },
      ],
      cut: 0,
    });
  });

  it("leaves out what is no note, and counts the notes past the limit", () => {
    const read = worksheetNotes(
      {
        A1: { c: "text" },
        A2: { c: [{ a: 1 }] },
        A3: { c: [{ t: "   " }] },
        XFE1: { c: [{ t: "off the grid" }] },
        "!x": { c: [{ t: "x" }] },
        B1: { c: [{ t: "one" }] },
        B2: { c: [{ t: "two" }] },
      },
      1,
    );
    assert.deepEqual(read, { notes: [{ cell: "B1", text: "one" }], cut: 1 });
    assert.deepEqual(worksheetNotes({}), { notes: [], cut: 0 });
  });

  it("keeps an author as written, spaces included and SheetJS's placeholder padded, and takes off only the author line naming it so", () => {
    const read = worksheetNotes({
      A1: { c: [{ a: " Ann ", t: " Ann :\nbody" }] },
      A2: { c: [{ a: "  ", t: "blank author" }] },
      A3: { c: [{ a: " sheetjsghost ", t: "ghost" }] },
    });
    assert.deepEqual(read.notes, [
      { cell: "A1", text: "body", author: " Ann " },
      { cell: "A2", text: "blank author" },
      { cell: "A3", text: "ghost", author: " sheetjsghost " },
    ]);
  });
});

const RULE_RANGES_SEED = Number(process.env["RULE_RANGES_SEED"] ?? Date.now() % 1_000_000);
const RULE_RANGES_TRIALS = 2_000;
const SEPARATORS = [" ", "  ", "\t", "\n", " \r\n "];
const WRITTEN = ["A1", "$B$2:C9", "C3", "D4:E5"];

describe(`ruleRanges over generated sqrefs (seed ${RULE_RANGES_SEED}; rerun with RULE_RANGES_SEED)`, () => {
  it("reads the ranges written, at most the limit, and tells a longer sqref, whatever the spaces between them", () => {
    forTrials(RULE_RANGES_SEED, RULE_RANGES_TRIALS, (random) => {
      const written = Array.from({ length: Math.floor(random() * (MAX_RULE_RANGES + 3)) }, () => pick(random, WRITTEN));
      const sqref = pick(random, SEPARATORS) + written.map((range) => range + pick(random, SEPARATORS)).join("");
      assert.deepEqual(
        ruleRanges(sqref).map(({ range }) => range),
        written.slice(0, MAX_RULE_RANGES).map((range) => range.replaceAll("$", "")),
        JSON.stringify(sqref),
      );
      assert.equal(rangesCut(sqref), written.length > MAX_RULE_RANGES, JSON.stringify(sqref));
    });
  });
});

describe("ruleRanges", () => {
  it("reads each range of a sqref with its distance from the first", () => {
    assert.deepEqual(ruleRanges(" $B$2:B9  D4 "), [
      { range: "B2:B9", offset: { rows: 0, cols: 0 } },
      { range: "D4", offset: { rows: 2, cols: 2 } },
    ]);
    assert.deepEqual(ruleRanges(""), []);
    assert.deepEqual(ruleRanges("nope B2"), []);
    assert.deepEqual(ruleRanges("A1 nope"), []);
    assert.deepEqual(ruleRanges("A1 B2 Sheet2!C3"), []);
    assert.deepEqual(ruleRanges("Sheet2!A1"), []);
    assert.equal(ruleRanges(Array.from({ length: MAX_RULE_RANGES + 5 }, (_, index) => `A${index + 1}`).join(" ")).length, MAX_RULE_RANGES);
  });
});

// Ground truth: LibreOffice 25.8 opening an .xlsx with these sqrefs (converted to .ods, read from its base-cell-address).
describe("the cell a multi-range rule's formulas are stored for", () => {
  const custom = (sqref: string, formula: string): string =>
    validations(`<dataValidation showErrorMessage="1" type="custom" sqref="${sqref}"><formula1>${formula}</formula1></dataValidation>`);
  const expression = (sqref: string, formula: string): string =>
    formats(sqref, `<cfRule type="expression" dxfId="0" priority="1"><formula>${formula}</formula></cfRule>`);

  it("is the top-left of the box around every range, whichever range is listed first", () => {
    assert.deepEqual(ruleRanges("H5 F2:F3"), [
      { range: "H5", offset: { rows: 3, cols: 2 } },
      { range: "F2:F3", offset: { rows: 0, cols: 0 } },
    ]);
    const expected = [
      { range: "H5", formula: "=H5<=I5" },
      { range: "F2:F3", formula: "=F2<=G2" },
    ];
    assert.deepEqual(
      worksheetValidations(custom("H5 F2:F3", "F2&lt;=G2"), ruleFormulaReader).validations.map(({ range, formula }) => ({ range, formula })),
      expected,
    );
    assert.deepEqual(
      worksheetConditionalFormats(expression("H5 F2:F3", "F2&lt;=G2"), ruleFormulaReader, DXFS).conditionalFormats.map(({ range, formula }) => ({
        range,
        formula,
      })),
      expected,
    );
  });

  it("leaves a rule out when its ranges share no top-left cell and its formulas move, and keeps one whose formulas do not", () => {
    const place = (formula: string) => (ranges: readonly { offset: { rows: number; cols: number } }[]) =>
      ranges.map(({ offset }) => (formula.includes("$") ? formula : offset));
    assert.equal(originsAgree("D2 B5", place("A1")), false);
    assert.equal(originsAgree("D2 B5", place("$A$1")), true);
    assert.equal(originsAgree("H5 F2:F3", place("A1")), true);
    assert.deepEqual(worksheetValidations(custom("D2 B5", "A1&lt;=A2"), ruleFormulaReader).notKept, [{ range: "D2 B5", reason: ORIGIN_UNSETTLED_REASON }]);
    assert.deepEqual(worksheetConditionalFormats(expression("C4:C6 B6:D6 D3", "A1&lt;=A2"), ruleFormulaReader, DXFS).notKept, [
      { range: "C4:C6 B6:D6 D3", reason: ORIGIN_UNSETTLED_REASON },
    ]);
    assert.deepEqual(
      worksheetValidations(custom("D2 B5", "$A$1&lt;=$A$2"), ruleFormulaReader).validations.map(({ range }) => range),
      ["D2", "B5"],
    );
  });
});

describe("worksheetValidations", () => {
  it("reads each of Excel's rule types back as a rule here", () => {
    const read = worksheetValidations(
      validations(
        [
          '<dataValidation showErrorMessage="1" type="list" allowBlank="1" showInputMessage="1" prompt="Pick" sqref="A1:A3"><formula1>"Low,2,High"</formula1></dataValidation>',
          '<dataValidation showErrorMessage="1" type="list" sqref="B1"><formula1>"TRUE,FALSE"</formula1></dataValidation>',
          '<dataValidation showErrorMessage="1" type="whole" operator="notEqual" errorStyle="warning" error="Not zero" sqref="C1"><formula1>0</formula1></dataValidation>',
          '<dataValidation showErrorMessage="1" type="date" sqref="D1"><formula1>45000</formula1><formula2>$E$1+30</formula2></dataValidation>',
          '<dataValidation showErrorMessage="1" type="custom" sqref="F2:F3 H5"><formula1>F2&lt;=G2</formula1></dataValidation>',
        ].join(""),
      ),
      ruleFormulaReader,
    );
    assert.deepEqual(read.validations, [
      { range: "A1:A3", type: "list", values: ["Low", 2, "High"], message: "Pick", reject: true, allowBlank: true },
      { range: "B1", type: "checkbox", reject: true, allowBlank: false },
      { range: "C1", type: "wholeNumber", operator: "<>", value: 0, error: "Not zero", reject: false, allowBlank: false },
      { range: "D1", type: "date", operator: "between", value: 45000, value2: "=$E$1+30", reject: true, allowBlank: false },
      { range: "F2:F3", type: "custom", formula: "=F2<=G2", reject: true, allowBlank: false },
      { range: "H5", type: "custom", formula: "=H5<=I5", reject: true, allowBlank: false },
    ]);
    assert.deepEqual(read.notKept, []);
  });

  it("shows a message only with its flag on, and refuses or asks only with the error alert on", () => {
    const rules = [
      '<dataValidation type="whole" operator="greaterThan" prompt="Hidden prompt" error="Hidden error" sqref="A1"><formula1>0</formula1></dataValidation>',
      '<dataValidation type="whole" operator="greaterThan" showInputMessage="0" showErrorMessage="0" prompt="P" error="E" sqref="A2"><formula1>0</formula1></dataValidation>',
      '<dataValidation type="whole" operator="greaterThan" showInputMessage="1" showErrorMessage="1" prompt="P" error="E" sqref="A3"><formula1>0</formula1></dataValidation>',
      '<dataValidation type="whole" operator="greaterThan" showInputMessage="1" errorStyle="stop" error="E" sqref="A4"><formula1>0</formula1></dataValidation>',
    ].join("");
    const base = { type: "wholeNumber", operator: ">", value: 0, allowBlank: false };
    assert.deepEqual(worksheetValidations(validations(rules), ruleFormulaReader).validations, [
      { range: "A1", ...base, reject: false },
      { range: "A2", ...base, reject: false },
      { range: "A3", ...base, message: "P", error: "E", reject: true },
      { range: "A4", ...base, reject: false },
    ]);
  });

  it("reads a rule Excel 2010's extension holds, its range and formula in child elements", () => {
    const x14 =
      '<x14:dataValidation showErrorMessage="1" type="list"><x14:formula1><xm:f>Lists!$A$1:$A$4</xm:f></x14:formula1><xm:sqref>C2:C9</xm:sqref></x14:dataValidation>';
    assert.deepEqual(
      worksheetValidations(sheet(`<extLst><ext><x14:dataValidations>${x14}</x14:dataValidations></ext></extLst>`), ruleFormulaReader).validations,
      [{ range: "C2:C9", type: "list", source: "Lists!$A$1:$A$4", reject: true, allowBlank: false }],
    );
  });

  it("names each rule it cannot keep, and the rules past the limit", () => {
    const read = worksheetValidations(
      validations(
        [
          '<dataValidation type="time" sqref="A1"><formula1>0.5</formula1></dataValidation>',
          '<dataValidation type="whole" operator="sideways" sqref="A2"><formula1>1</formula1></dataValidation>',
          '<dataValidation type="whole" operator="between" sqref="A3"><formula1>1</formula1></dataValidation>',
          '<dataValidation type="custom" sqref="A4"><formula1>[1]Other!A1&gt;0</formula1></dataValidation>',
          '<dataValidation type="list" sqref="A5"><formula1>""</formula1></dataValidation>',
          '<dataValidation type="list" sqref="Q0"><formula1>"a"</formula1></dataValidation>',
          '<dataValidation sqref="A6"/>',
          `<dataValidation type="list" sqref="A7"><formula1>"${"x".repeat(EXCEL_LIST_CHARACTERS + 1)}"</formula1></dataValidation>`,
          '<dataValidation type="list" sqref="C1"><formula1>"a""b,c"</formula1></dataValidation>',
          '<dataValidation type="list" sqref="C2"><formula1>"a,,b"</formula1></dataValidation>',
          '<dataValidation type="list" sqref="C3"><formula1>"a,b,"</formula1></dataValidation>',
          '<dataValidation type="list" sqref="C4 nope"><formula1>"a"</formula1></dataValidation>',
          '<dataValidation type="list" sqref="A8:A9 A9"><formula1>"a"</formula1></dataValidation>',
          '<dataValidation type="whole" operator="notEqual" errorStyle="information" sqref="A10"><formula1>0</formula1></dataValidation>',
          '<dataValidation type="custom" sqref="B1"><formula1>TRUE</formula1></dataValidation>',
          '<dataValidation type="custom" sqref="B2"><formula1>TRUE</formula1></dataValidation>',
        ].join(""),
      ),
      ruleFormulaReader,
      1,
    );
    assert.equal(read.validations.length, 1);
    assert.deepEqual(read.notKept, [
      { range: "A1", reason: "a time rule has no counterpart here" },
      { range: "A2", reason: "its operator sideways is not one a rule here takes" },
      { range: "A3", reason: "its formula cannot be read here" },
      { range: "A4", reason: "its formula cannot be read here" },
      { range: "A5", reason: "its list is empty" },
      { range: "Q0", reason: "its range is not one on this sheet" },
      { range: "A6", reason: "a none rule has no counterpart here" },
      { range: "A7", reason: `its list is longer than Excel's ${EXCEL_LIST_CHARACTERS} characters` },
      { range: "C1", reason: "an item of its list holds a quote" },
      { range: "C2", reason: "an item of its list is empty" },
      { range: "C3", reason: "an item of its list is empty" },
      { range: "C4 nope", reason: "its range is not one on this sheet" },
      { range: "A8:A9 A9", reason: "range A9 overlaps rule 1's; a cell takes one rule, as in Excel" },
      { range: "A10", reason: "its error alert is neither Stop nor Warning, the two a rule here gives" },
      { range: "B2", reason: "a sheet keeps at most 1 rules" },
    ]);
    assert.deepEqual(worksheetValidations("", ruleFormulaReader), { validations: [], notKept: [] });
    assert.deepEqual(worksheetValidations("<dataValidation type=", ruleFormulaReader), { validations: [], notKept: [] });
  });
});

describe("differentialFormats", () => {
  it("reads each dxf's RGB fill, font colour, bold and italic, and a theme colour as one it cannot draw", () => {
    const read = differentialFormats(
      '<styleSheet><dxfs><dxf><font><b val="0"/><i/><color rgb="FF9C0006"/></font><fill><patternFill patternType="solid"><fgColor rgb="FF00FF00"/><bgColor rgb="FFFF0000"/></patternFill></fill></dxf><dxf><font><color theme="1"/></font></dxf></dxfs></styleSheet>',
    );
    assert.deepEqual(read, [{ fill: "#00ff00", color: "#9c0006", bold: false, italic: true }, null]);
    assert.deepEqual(differentialFormats(""), []);
  });

  it("reads the first dxfs list's formats up to the limit", () => {
    const dxf = "<dxf><font><b/></font></dxf>";
    const read = differentialFormats(`<styleSheet><dxfs>${dxf.repeat(MAX_XLSX_DXFS + 2)}</dxfs><dxfs>${dxf}</dxfs></styleSheet>`);
    assert.equal(read.length, MAX_XLSX_DXFS);
    assert.deepEqual(read.at(-1), { bold: true });
  });

  it("judges only the colours a look draws: a solid fill's bgColor, a fill of no pattern and a border side with no line do not count", () => {
    const read = differentialFormats(
      [
        '<styleSheet><dxfs><dxf><fill><patternFill patternType="solid"><fgColor rgb="FFFF0000"/><bgColor theme="1"/></patternFill></fill></dxf>',
        '<dxf><font><b/></font><fill><patternFill patternType="none"><fgColor theme="2"/><bgColor indexed="64"/></patternFill></fill></dxf>',
        '<dxf><font><i/></font><border><left style="none"><color theme="3"/></left><right/></border></dxf>',
        '<dxf><fill><patternFill><bgColor theme="1"/></patternFill></fill></dxf>',
        '<dxf><font><color rgb="FF00FF00" tint="0.4"/></font></dxf></dxfs></styleSheet>',
      ].join(""),
    );
    assert.deepEqual(read, [{ fill: "#ff0000" }, { bold: true }, { italic: true }, null, null]);
  });

  it("reads a fill of no pattern as none, and one drawn as a pattern or gradient as one it cannot draw", () => {
    const read = differentialFormats(
      [
        '<styleSheet><dxfs><dxf><font><b/></font><fill><patternFill patternType="none"><bgColor rgb="FFFF0000"/></patternFill></fill></dxf>',
        '<dxf><fill><patternFill patternType="gray125"><bgColor rgb="FFFF0000"/></patternFill></fill></dxf>',
        '<dxf><fill><gradientFill degree="90"><stop position="0"><color rgb="FFFF0000"/></stop></gradientFill></fill></dxf>',
        '<dxf><fill><patternFill><bgColor rgb="FFFFC7CE"/></patternFill></fill></dxf></dxfs></styleSheet>',
      ].join(""),
    );
    assert.deepEqual(read, [{ bold: true }, null, null, { fill: "#ffc7ce" }]);
  });

  it("reads a dxf with any part a highlight does not draw as written as one it cannot draw", () => {
    const dxfs = [
      '<dxf><border><left style="thin"><color rgb="FF000000"/></left></border></dxf>',
      '<dxf><numFmt numFmtId="164" formatCode="0.0%"/></dxf>',
      "<dxf><font><u/></font></dxf>",
      "<dxf><font><strike/></font></dxf>",
      '<dxf><font><b/><color theme="1"/></font></dxf>',
      '<dxf><font><b/><sz val="14"/></font></dxf>',
      '<dxf><fill><patternFill><bgColor rgb="FFFF0000" tint="0.4"/></patternFill></fill></dxf>',
      '<dxf><font><b/></font><border><left/><right style="none"/></border></dxf>',
    ];
    assert.deepEqual(differentialFormats(`<styleSheet><dxfs>${dxfs.join("")}</dxfs></styleSheet>`), [null, null, null, null, null, null, null, { bold: true }]);
  });

  it("reads a dxf writing a part twice as one it cannot draw, and one writing each once as its highlight", () => {
    const dxfs = [
      '<dxf><font><color rgb="FFFF0000"/><color rgb="FF00FF00"/></font></dxf>',
      '<dxf><font><b/><b val="0"/></font></dxf>',
      "<dxf><font><i/></font><font><b/></font></dxf>",
      '<dxf><fill><patternFill><bgColor rgb="FFFF0000"/><bgColor rgb="FF00FF00"/></patternFill></fill></dxf>',
      '<dxf><fill><patternFill><bgColor rgb="FFFF0000"/></patternFill><patternFill/></fill></dxf>',
      '<dxf><font><b/><i/><color rgb="FFFF0000"/></font><fill><patternFill><bgColor rgb="FFFFFF00"/></patternFill></fill></dxf>',
    ];
    assert.deepEqual(differentialFormats(`<styleSheet><dxfs>${dxfs.join("")}</dxfs></styleSheet>`), [
      null,
      null,
      null,
      null,
      null,
      { fill: "#ffff00", color: "#ff0000", bold: true, italic: true },
    ]);
  });
});

describe("worksheetConditionalFormats", () => {
  it("reads rules in priority order across blocks, each range with its formula moved", () => {
    const xml = sheet(
      [
        '<conditionalFormatting sqref="A1:A4 C2"><cfRule type="expression" dxfId="0" priority="2" stopIfTrue="1"><formula>$B1&gt;A1</formula></cfRule></conditionalFormatting>',
        '<conditionalFormatting sqref="B1:B4"><cfRule type="cellIs" operator="between" dxfId="0" priority="1"><formula>"a""b"</formula><formula>$D$1</formula></cfRule></conditionalFormatting>',
      ].join(""),
    );
    assert.deepEqual(worksheetConditionalFormats(xml, ruleFormulaReader, DXFS).conditionalFormats, [
      { range: "B1:B4", type: "cellValue", operator: "between", value: 'a"b', value2: "=$D$1", style: { fill: "#ffc7ce" } },
      { range: "A1:A4", type: "formula", formula: "=$B1>A1", style: { fill: "#ffc7ce" }, stopIfTrue: true },
      { range: "C2", type: "formula", formula: "=$B2>C2", style: { fill: "#ffc7ce" }, stopIfTrue: true },
    ]);
  });

  it("names a cell-value rule whose value is a text starting with =, and keeps one whose value is a formula", () => {
    const rules = [
      '<cfRule type="cellIs" operator="equal" priority="1" dxfId="0"><formula>"=A1"</formula></cfRule>',
      '<cfRule type="cellIs" operator="between" priority="2" dxfId="0"><formula>"a"</formula><formula>"=B1"</formula></cfRule>',
      '<cfRule type="cellIs" operator="equal" priority="3" dxfId="0"><formula>A1</formula></cfRule>',
    ].join("");
    const read = worksheetConditionalFormats(formats("C1:C4", rules), ruleFormulaReader, DXFS);
    assert.deepEqual(read.conditionalFormats, [{ range: "C1:C4", type: "cellValue", operator: "=", value: "=A1", style: { fill: "#ffc7ce" } }]);
    assert.deepEqual(
      read.notKept.map(({ reason }) => reason),
      Array.from({ length: 2 }, () => "its value is a text starting with =, which a rule here reads as a formula"),
    );
  });

  it("keeps an average rule whose equalAverage is written off, as Excel's default", () => {
    const rule = '<cfRule type="aboveAverage" equalAverage="0" priority="1" dxfId="0"/>';
    const read = worksheetConditionalFormats(formats("A1:A9", rule), ruleFormulaReader, DXFS);
    assert.deepEqual(read.conditionalFormats, [{ range: "A1:A9", type: "aboveAverage", style: { fill: "#ffc7ce" } }]);
  });

  it("reads a text rule as text only when it tests containing its text, and any other through its stored formula", () => {
    const rules = [
      '<cfRule type="containsText" operator="containsText" text="x" priority="1" dxfId="0"><formula>NOT(ISERROR(SEARCH("x",A1)))</formula></cfRule>',
      '<cfRule type="containsText" text="y" priority="2" dxfId="0"><formula>NOT(ISERROR(SEARCH("y",A1)))</formula></cfRule>',
      '<cfRule type="containsText" operator="notContains" text="x" priority="3" dxfId="0"><formula>ISERROR(SEARCH("x",A1))</formula></cfRule>',
      '<cfRule type="containsText" operator="beginsWith" text="x" priority="4" dxfId="0"><formula>LEFT(A1,1)="x"</formula></cfRule>',
      '<cfRule type="containsText" operator="containsText" priority="5" dxfId="0"><formula>ISNUMBER(A1)</formula></cfRule>',
      '<cfRule type="containsText" operator="notContains" text="x" priority="6" dxfId="0"/>',
    ].join("");
    const read = worksheetConditionalFormats(formats("A1:A9", rules), ruleFormulaReader, DXFS);
    const style = { fill: "#ffc7ce" };
    assert.deepEqual(read.conditionalFormats, [
      { range: "A1:A9", type: "containsText", text: "x", style },
      { range: "A1:A9", type: "containsText", text: "y", style },
      { range: "A1:A9", type: "formula", formula: '=ISERROR(SEARCH("x",A1))', style },
      { range: "A1:A9", type: "formula", formula: '=LEFT(A1,1)="x"', style },
      { range: "A1:A9", type: "formula", formula: "=ISNUMBER(A1)", style },
    ]);
    assert.equal(read.notKept.length, 1);
  });

  it("reads Excel's other rule types, and leaves the extension's copy of a data bar out", () => {
    const rules = [
      '<cfRule type="top10" rank="5" priority="1" dxfId="0"/>',
      '<cfRule type="aboveAverage" aboveAverage="0" priority="2" dxfId="0"/>',
      '<cfRule type="uniqueValues" priority="3" dxfId="0"/>',
      '<cfRule type="notContainsBlanks" priority="4" dxfId="0"><formula>LEN(TRIM(A1))&gt;0</formula></cfRule>',
      '<cfRule type="dataBar" priority="5"><dataBar><cfvo type="min"/><cfvo type="percent" val="80"/><color rgb="FF638EC6"/></dataBar><extLst><ext><x14:id>{1}</x14:id></ext></extLst></cfRule>',
      '<cfRule type="iconSet" priority="6"><iconSet iconSet="3Flags" percent="1"><cfvo type="percent" val="0"/><cfvo type="num" val="5" gte="0"/><cfvo type="percentile" val="90"/></iconSet></cfRule>',
    ].join("");
    const extension =
      '<extLst><ext><x14:conditionalFormattings><x14:conditionalFormatting><x14:cfRule type="dataBar" id="{1}"/></x14:conditionalFormatting></x14:conditionalFormattings></ext></extLst>';
    const read = worksheetConditionalFormats(
      sheet(`<conditionalFormatting sqref="A1:A9">${rules}</conditionalFormatting>${extension}`),
      ruleFormulaReader,
      DXFS,
    );
    const style = { fill: "#ffc7ce" };
    assert.deepEqual(read.conditionalFormats, [
      { range: "A1:A9", type: "top", rank: 5, percent: false, style },
      { range: "A1:A9", type: "belowAverage", style },
      { range: "A1:A9", type: "unique", style },
      { range: "A1:A9", type: "formula", formula: "=LEN(TRIM(A1))>0", style },
      { range: "A1:A9", type: "dataBar", min: { type: "min" }, max: { type: "percent", value: 80 }, color: "#638ec6" },
      {
        range: "A1:A9",
        type: "iconSet",
        icons: "3Flags",
        stops: [
          { type: "number", value: 5, gte: false },
          { type: "percentile", value: 90 },
        ],
      },
    ]);
    assert.deepEqual(read.notKept, []);
  });

  it("gives a data bar written without its colour Excel's default bar colour", () => {
    const xml = formats("A1:A9", '<cfRule type="dataBar" priority="1"><dataBar><cfvo type="min"/><cfvo type="max"/></dataBar></cfRule>');
    assert.deepEqual(worksheetConditionalFormats(xml, ruleFormulaReader, DXFS).conditionalFormats, [
      { range: "A1:A9", type: "dataBar", min: { type: "min" }, max: { type: "max" }, color: DEFAULT_BAR_COLOUR },
    ]);
  });

  it("names a data bar with other than two thresholds or more than one colour", () => {
    const bars = [
      '<cfRule type="dataBar" priority="1"><dataBar><cfvo type="min"/><cfvo type="num" val="5"/><cfvo type="max"/><color rgb="FF638EC6"/></dataBar></cfRule>',
      '<cfRule type="dataBar" priority="2"><dataBar><cfvo type="min"/><color rgb="FF638EC6"/></dataBar></cfRule>',
      '<cfRule type="dataBar" priority="3"><dataBar><cfvo type="min"/><cfvo type="max"/><color rgb="FF638EC6"/><color rgb="FFFF0000"/></dataBar></cfRule>',
    ];
    bars.forEach((bar) => {
      const read = worksheetConditionalFormats(formats("A1:A9", bar), ruleFormulaReader, DXFS);
      assert.deepEqual(read.conditionalFormats, []);
      assert.deepEqual(
        read.notKept.map(({ reason }) => reason),
        ["its bar has other than two thresholds or more than one colour"],
      );
    });
  });

  it("names each rule it cannot keep, and the rules past the limit", () => {
    const rules = [
      '<cfRule type="cellIs" operator="greaterThan" priority="1" dxfId="1"><formula>0</formula></cfRule>',
      '<cfRule type="cellIs" operator="greaterThan" priority="2" dxfId="9"><formula>0</formula></cfRule>',
      '<cfRule type="aboveAverage" stdDev="1" priority="3" dxfId="0"/>',
      '<cfRule type="colorScale" priority="4"><colorScale><cfvo type="formula" val="$A$1"/><cfvo type="max"/><color rgb="FF000000"/><color theme="4"/></colorScale></cfRule>',
      '<cfRule type="cellIs" operator="beside" priority="5" dxfId="0"><formula>0</formula></cfRule>',
      '<cfRule type="expression" priority="6" dxfId="0"><formula>[2]Other!A1</formula></cfRule>',
      '<cfRule type="expression" priority="7" dxfId="0"/>',
      '<cfRule priority="8" dxfId="0"/>',
      '<cfRule type="top10" rank="0" priority="8" dxfId="0"/>',
      '<cfRule type="containsText" operator="containsText" text="" priority="8" dxfId="0"><formula>NOT(ISERROR(SEARCH("",B2)))</formula></cfRule>',
      '<cfRule type="dataBar" priority="8"><dataBar showValue="0"><cfvo type="min"/><cfvo type="max"/><color rgb="FF638EC6"/></dataBar></cfRule>',
      '<cfRule type="dataBar" priority="8"><dataBar gradient="0"><cfvo type="min"/><cfvo type="max"/><color rgb="FF638EC6"/></dataBar></cfRule>',
      '<cfRule type="dataBar" priority="8"><dataBar minLength="50" maxLength="90"><cfvo type="min"/><cfvo type="max"/><color rgb="FF638EC6"/></dataBar></cfRule>',
      '<cfRule type="dataBar" priority="8"><dataBar border="1"><cfvo type="min"/><cfvo type="max"/><color rgb="FF638EC6"/></dataBar></cfRule>',
      '<cfRule type="iconSet" priority="8"><iconSet iconSet="3Arrows" percent="0"><cfvo type="num" val="0"/><cfvo type="num" val="5"/><cfvo type="num" val="9"/></iconSet></cfRule>',
      '<cfRule type="iconSet" priority="8"><iconSet iconSet="3Arrows" custom="1"><cfvo type="percent" val="0"/><cfvo type="percent" val="33"/><cfvo type="percent" val="67"/><cfIcon iconSet="3Flags" iconId="0"/></iconSet></cfRule>',
      '<cfRule type="cellIs" operator="greaterThan" priority="8" dxfId="2"><formula>0</formula></cfRule>',
      '<cfRule type="cellIs" operator="greaterThan" priority="8" dxfId="3"><formula>0</formula></cfRule>',
      '<cfRule type="duplicateValues" priority="9" dxfId="0"/>',
      '<cfRule type="duplicateValues" priority="10" dxfId="0"/>',
    ].join("");
    const read = worksheetConditionalFormats(formats("B2:B9", rules), ruleFormulaReader, DXFS, 1);
    assert.deepEqual(read.conditionalFormats, [{ range: "B2:B9", type: "duplicate", style: { fill: "#ffc7ce" } }]);
    assert.deepEqual(
      read.notKept.map(({ reason }) => reason),
      [
        "its look has a part a rule here does not draw",
        "its look has no RGB fill, colour, bold or italic",
        "stdDev and equalAverage have no counterpart here",
        "a threshold is a formula or a colour is not RGB",
        "its operator beside is not one a rule here takes",
        "its formula cannot be read here",
        "its formula cannot be read here",
        "a typeless rule has no counterpart here",
        "rank 0 is not a whole number from 1 to 1000",
        'text "" is no text',
        "its bar sets a length, hides the value or is drawn otherwise than a bar here draws",
        "its bar sets a length, hides the value or is drawn otherwise than a bar here draws",
        "its bar sets a length, hides the value or is drawn otherwise than a bar here draws",
        "its bar sets a length, hides the value or is drawn otherwise than a bar here draws",
        "its icons are custom, or its thresholds are read otherwise than as percents of the range",
        "its icons are custom, or its thresholds are read otherwise than as percents of the range",
        "its look has a part a rule here does not draw",
        "its look has a part a rule here does not draw",
        "a sheet keeps at most 1 conditional formats",
      ],
    );
    assert.deepEqual(worksheetConditionalFormats("", ruleFormulaReader, []), { conditionalFormats: [], notKept: [] });
    assert.deepEqual(worksheetConditionalFormats(formats("", "<cfRule"), ruleFormulaReader, []), { conditionalFormats: [], notKept: [] });
  });
});

describe("the reply about an opened file's rules", () => {
  it("names the rules not kept and the notes past the limit, and drops the features now read", () => {
    const note = xlsxRulesNote({
      notKept: [{ sheet: "Data", kind: "data validation rule", rule: { range: "A1", reason: "a time rule has no counterpart here" } }],
      notesCut: [{ sheet: "Data", count: 3 }],
      unread: [],
    });
    assert.equal(
      note,
      ' Not kept from the file\'s rules: the data validation rule on "Data"!A1 (a time rule has no counterpart here). Notes past the most a sheet keeps were left out: 3 on "Data".',
    );
    assert.equal(xlsxRulesNote({ notKept: [], notesCut: [], unread: [] }), "");
    assert.deepEqual(droppedAfterRules(["charts", "comments and notes", "conditional formatting", "data validation", "macros"]), ["charts", "macros"]);
  });
});

describe("the read limits of conditional formats and data validation", () => {
  const RULE_KINDS = [
    '<cfRule type="cellIs" operator="greaterThan" priority="3" dxfId="0"><formula>0</formula></cfRule>',
    '<cfRule type="expression" priority="1" dxfId="0"><formula>A1&gt;0</formula></cfRule>',
    '<cfRule type="cellIs" operator="beside" priority="2" dxfId="0"><formula>0</formula></cfRule>',
    '<cfRule type="duplicateValues" dxfId="0"/>',
  ];
  const VALIDATION_KINDS = [
    '<dataValidation type="list" sqref="A1 B2:B4"><formula1>"a,b"</formula1></dataValidation>',
    '<dataValidation type="time" sqref="C1"/>',
    '<dataValidation type="whole" sqref="D1:D9"><formula1>1</formula1><formula2>9</formula2></dataValidation>',
  ];
  const SEED_READ = 1684;
  const TRIALS = 400;
  const MOST_BLOCKS = 6;
  const MOST_RULES = 4;
  const MOST_LIMIT = 8;

  it("reads a sheet at or below its read limit as a read without one, and keeps none past it", () => {
    forTrials(SEED_READ, TRIALS, (random) => {
      const [limit, readLimit] = [Math.floor(random() * MOST_LIMIT), Math.floor(random() * MOST_LIMIT)];
      const blocks = Array.from({ length: Math.floor(random() * MOST_BLOCKS) }, () =>
        Array.from({ length: Math.floor(random() * MOST_RULES) }, () => pick(random, RULE_KINDS)),
      );
      const xml = sheet(blocks.map((rules, index) => `<conditionalFormatting sqref="A${index + 1}">${rules.join("")}</conditionalFormatting>`).join(""));
      const past = blocks.length > readLimit || blocks.flat().length > readLimit;
      const unlimited = worksheetConditionalFormats(xml, ruleFormulaReader, DXFS, limit, unmetered, Number.POSITIVE_INFINITY);
      const read = worksheetConditionalFormats(xml, ruleFormulaReader, DXFS, limit, unmetered, readLimit);
      assert.deepEqual(read, past ? { conditionalFormats: [], notKept: [], readLimit } : unlimited);
      const written = Array.from({ length: Math.floor(random() * MOST_LIMIT) }, () => pick(random, VALIDATION_KINDS));
      const validated = worksheetValidations(validations(written.join("")), ruleFormulaReader, limit, unmetered, readLimit);
      const whole = worksheetValidations(validations(written.join("")), ruleFormulaReader, limit, unmetered, Number.POSITIVE_INFINITY);
      assert.deepEqual(validated, written.length > readLimit ? { validations: [], notKept: [], readLimit } : whole);
    });
  });

  it("stops at the read limits it is given by default", () => {
    const rule = '<conditionalFormatting sqref="A1"><cfRule type="duplicateValues" dxfId="0"/></conditionalFormatting>';
    assert.equal(worksheetConditionalFormats(sheet(rule.repeat(MAX_XLSX_CONDITIONAL_FORMATS_READ)), ruleFormulaReader, DXFS).readLimit, undefined);
    assert.equal(
      worksheetConditionalFormats(sheet(rule.repeat(MAX_XLSX_CONDITIONAL_FORMATS_READ + 1)), ruleFormulaReader, DXFS).readLimit,
      MAX_XLSX_CONDITIONAL_FORMATS_READ,
    );
    const check = '<dataValidation type="list" sqref="A1"><formula1>"a"</formula1></dataValidation>';
    assert.equal(worksheetValidations(validations(check.repeat(MAX_XLSX_VALIDATIONS_READ)), ruleFormulaReader).readLimit, undefined);
    assert.equal(worksheetValidations(validations(check.repeat(MAX_XLSX_VALIDATIONS_READ + 1)), ruleFormulaReader).readLimit, MAX_XLSX_VALIDATIONS_READ);
  });

  // The markup's lexical pass reads a part once, and conditional formats also search it once for extension lists;
  // past those, only the elements up to one past the read limit are read, each a few times at most.
  const READS_PER_CHARACTER = 3;
  const RULES = 50_000;
  const READ_LIMIT = 10;
  const [FORMATS_WHOLE_PASSES, CHECKS_WHOLE_PASSES] = [2, 1];
  const budgetFor = (whole: number, wholePasses: number, unit: number): number => wholePasses * whole + READS_PER_CHARACTER * (READ_LIMIT + 1) * unit + 1;

  it("reads no further than one past the read limit, within a budget the whole read exceeds", () => {
    const rule = '<conditionalFormatting sqref="A1"><cfRule type="duplicateValues" dxfId="0"/></conditionalFormatting>';
    const formatsXml = sheet(rule.repeat(RULES));
    const formatsBudget = budgetFor(formatsXml.length, FORMATS_WHOLE_PASSES, rule.length);
    const formatsRead = worksheetConditionalFormats(formatsXml, ruleFormulaReader, DXFS, 1, workBudget(formatsBudget).meter, READ_LIMIT);
    assert.equal(formatsRead.readLimit, READ_LIMIT);
    assert.throws(() => worksheetConditionalFormats(formatsXml, ruleFormulaReader, DXFS, 1, workBudget(formatsBudget).meter, Number.POSITIVE_INFINITY));
    // One block holding every rule: finding the block's end reads the part once more.
    const ruleOnly = '<cfRule type="duplicateValues" dxfId="0"/>';
    const blockXml = formats("A1", ruleOnly.repeat(RULES));
    const blockBudget = budgetFor(blockXml.length, FORMATS_WHOLE_PASSES + 1, ruleOnly.length);
    assert.equal(worksheetConditionalFormats(blockXml, ruleFormulaReader, DXFS, 1, workBudget(blockBudget).meter, READ_LIMIT).readLimit, READ_LIMIT);
    assert.throws(() => worksheetConditionalFormats(blockXml, ruleFormulaReader, DXFS, 1, workBudget(blockBudget).meter, Number.POSITIVE_INFINITY));
    const check = '<dataValidation type="list" sqref="A1"><formula1>"a"</formula1></dataValidation>';
    const checksXml = validations(check.repeat(RULES));
    const checksBudget = budgetFor(checksXml.length, CHECKS_WHOLE_PASSES, check.length);
    assert.equal(worksheetValidations(checksXml, ruleFormulaReader, 1, workBudget(checksBudget).meter, READ_LIMIT).readLimit, READ_LIMIT);
    assert.throws(() => worksheetValidations(checksXml, ruleFormulaReader, 1, workBudget(checksBudget).meter, Number.POSITIVE_INFINITY));
  });

  it("names each sheet's kind of rules left unread, once", () => {
    const note = xlsxRulesNote({
      notKept: [],
      notesCut: [],
      unread: [
        { sheet: "Data", kind: "conditional format", readLimit: MAX_XLSX_CONDITIONAL_FORMATS_READ },
        { sheet: "Inputs", kind: "data validation rule", readLimit: MAX_XLSX_VALIDATIONS_READ },
      ],
    });
    assert.equal(
      note,
      ` Not read, a sheet holding more rules than are read: the conditional formats on "Data" (more than ${MAX_XLSX_CONDITIONAL_FORMATS_READ}), the data validation rules on "Inputs" (more than ${MAX_XLSX_VALIDATIONS_READ}).`,
    );
  });
});
