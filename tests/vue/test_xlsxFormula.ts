import { describe, it } from "node:test";
import assert from "node:assert/strict";
import "agentcalc/internal/functions/index";
import { functionRegistry } from "agentcalc/internal/registry";
import { EXCEL_MAX_FORMULA_LENGTH, excelStoredFormula } from "../../src/vue/xlsxFormula.js";
import { EXCEL_MAX_NESTED_CALLS, EXCEL_MAX_TEXT_CONSTANT_LENGTH } from "../../src/vue/excelFormulaAllowlist.js";
import { formulaTokens } from "agentcalc/internal/formulaTokens";
import { EXCEL_FUNCTION_NAMES, PREFIXED_FUNCTION_NAMES, WORKSHEET_ONLY_FUNCTION_NAMES } from "../../src/vue/excelFunctionNames.js";
import { BARE_FUNCTION_NAMES } from "../../src/vue/excelBareFunctionNames.js";

const nested = (depth: number): string => "ABS(".repeat(depth) + "1" + ")".repeat(depth);
const nestedAts = (depth: number): string => `=${"@".repeat(depth)}A1:A3`;

describe("excelStoredFormula: formulas Excel reads as this engine does", () => {
  it("writes a formula of Excel's own functions without its =", () => {
    assert.equal(excelStoredFormula("=SUM(A1:B2)*2"), "SUM(A1:B2)*2");
    assert.equal(excelStoredFormula("SUM(A1)"), "SUM(A1)");
    assert.equal(excelStoredFormula("=sum(a1)"), "SUM(A1)");
    assert.equal(excelStoredFormula("=IF(A1>0,TRUE,FALSE)"), "IF(A1>0,TRUE,FALSE)");
    assert.equal(excelStoredFormula("=LOG10(100)*1.5E+3"), "LOG10(100)*1.5E+3");
    assert.equal(excelStoredFormula("={1,2;3,4}"), "{1,2;3,4}");
    assert.equal(excelStoredFormula('=HYPERLINK("https://example.com",A1)'), 'HYPERLINK("https://example.com",A1)');
  });

  it("prefixes the functions Excel added after 2007, as Excel's own files spell them", () => {
    // IronCalc's DynamicArrays.xlsx (saved by Excel): _xlfn.SEQUENCE, _xlfn._xlws.FILTER, _xlfn.ANCHORARRAY.
    assert.equal(excelStoredFormula("=XLOOKUP(A1,B:B,C:C)"), "_xlfn.XLOOKUP(A1,B:B,C:C)");
    assert.equal(excelStoredFormula("=SEQUENCE(10,2,5,2)"), "_xlfn.SEQUENCE(10,2,5,2)");
    assert.equal(excelStoredFormula("=FILTER(A3:A12,B3:B12>20)"), "_xlfn._xlws.FILTER(A3:A12,B3:B12>20)");
    assert.equal(excelStoredFormula("=SORT(A1:A3)"), "_xlfn._xlws.SORT(A1:A3)");
    assert.equal(excelStoredFormula("=STDEV.S(A1:A3)+stdev(A1:A3)"), "_xlfn.STDEV.S(A1:A3)+STDEV(A1:A3)");
    assert.equal(excelStoredFormula("=JIS(A1)"), "DBCS(A1)");
  });

  it("writes a spilled range reference as ANCHORARRAY, its sheet included", () => {
    assert.equal(excelStoredFormula("=TAKE(A3#,3,1)"), "_xlfn.TAKE(_xlfn.ANCHORARRAY(A3),3,1)");
    ["=Jan:Mar!A1#", "=SUM(A1:B2#)", "=SUM('Q1':'Q2'!A1#)"].forEach((formula) => assert.equal(excelStoredFormula(formula), null, formula));
    assert.equal(excelStoredFormula("=A1#*2+-B1#%"), "_xlfn.ANCHORARRAY(A1)*2+-_xlfn.ANCHORARRAY(B1)%");
    assert.equal(excelStoredFormula("=SUM('My Sheet'!A1:'My Sheet'!B3)"), "SUM('My Sheet'!A1:'My Sheet'!B3)");
    assert.equal(excelStoredFormula("=SUM('My data'!B2#)+Data!$C$1#"), "SUM(_xlfn.ANCHORARRAY('My data'!B2))+_xlfn.ANCHORARRAY(Data!$C$1)");
  });

  it("keeps the formulas #659 found refused: a non-ASCII sheet name and a sheet-qualified range end", () => {
    assert.equal(excelStoredFormula("=SUM(基準!B:C)"), "SUM(基準!B:C)");
    assert.equal(excelStoredFormula("=見当たらない!B1"), "見当たらない!B1");
    assert.equal(excelStoredFormula("=SUM(Data!B:Data!B)"), "SUM(Data!B:Data!B)");
    assert.equal(excelStoredFormula("=SUM(Sheet1:Sheet3!A1:A2)"), "SUM(Sheet1:Sheet3!A1:A2)");
    assert.equal(excelStoredFormula("=SUM('Q 1':'Q 2'!A1)"), "SUM('Q 1:Q 2'!A1)");
    assert.equal(excelStoredFormula("=SUM('Jan:Mar'!A1)"), "SUM(Jan:Mar!A1)");
    assert.equal(excelStoredFormula("=SUM((A1)#)"), "SUM(_xlfn.ANCHORARRAY(A1))");
    assert.equal(excelStoredFormula("=SUM(A:C:E:G)+ROWS(1:3:5:7)"), "SUM(A:C:E:G)+ROWS(1:3:5:7)");
    assert.equal(excelStoredFormula("=B:B 2:2"), "B:B 2:2");
  });

  it("refuses a range a bracket sets on two sheets, and keeps one the prefix covers whole (#1807)", () => {
    ["=('My Sheet'!D1):$B2", "=SUM(Data!A1:(B2))", "=SUM(Data!A1:(B2:C3))", "=ROWS((Data!A:A):B:B)", "=SUM((Jan:Mar!A1):B2)", "=SUM((Data!A1:B2):C3)"].forEach(
      (formula) => assert.equal(excelStoredFormula(formula), null, formula),
    );
    assert.equal(excelStoredFormula("='My Sheet'!D1:$B2"), "'My Sheet'!D1:$B2");
    assert.equal(excelStoredFormula("=SUM((Data!A1):Data!B2)"), "SUM(Data!A1:Data!B2)");
    assert.equal(excelStoredFormula("=SUM((A1):(B2))"), "SUM(A1:B2)");
    assert.equal(excelStoredFormula("=SUM(Data!A1:B2:C3)"), "SUM(Data!A1:B2:C3)");
  });

  it("refuses a range whose stored text would read as a 3-D span, and keeps a chain of lines that reads back (#1808)", () => {
    ["=SUM((Data!A:B):Data!C)", "=SUM((Data!A:B):Data!C:C)", "=SUM((Data!A:B):Data!C1)", "=SUM((Data!A:B:C):Data!D)"].forEach((formula) =>
      assert.equal(excelStoredFormula(formula), null, formula),
    );
    [
      ["=SUM(Data!A:Data!B:Data!C)", "SUM(Data!A:Data!B:Data!C)"],
      ["=SUM((Data!1:2):Data!3)", "SUM(Data!1:2:Data!3)"],
      ["=SUM(Data!A:B:C)", "SUM(Data!A:B:C)"],
      ["=ROWS(3:8:2)", "ROWS(3:8:2)"],
      ["=SUM((Data!A:$B):Data!C)", "SUM(Data!A:$B:Data!C)"],
      ["=SUM((Data!A:B):(Data!C:D))", "SUM(Data!A:B:(Data!C:D))"],
    ].forEach(([formula = "", stored]) => assert.equal(excelStoredFormula(formula), stored, formula));
    assert.equal(excelStoredFormula("=SUM((Data!A:B):Data!C)", { absoluteReferences: true }), "SUM(Data!$A:$B:Data!$C)");
  });

  it("quotes a sheet name only where Excel needs quotes", () => {
    [
      ["='Data'!A1", "Data!A1"],
      ["='My data'!A1", "'My data'!A1"],
      ["='A1'!B2", "'A1'!B2"],
      ["='R1C1'!B2", "'R1C1'!B2"],
      ["='TRUE'!B2", "'TRUE'!B2"],
      ["='2024'!B2", "'2024'!B2"],
      ["='It''s'!B2", "'It''s'!B2"],
      ["=Sheet_1.x!B2", "Sheet_1.x!B2"],
    ].forEach(([formula = "", stored]) => assert.equal(excelStoredFormula(formula), stored, formula));
  });

  it("refuses a space between a function's name and its bracket, which this engine reads as a name, not a call", () => {
    ["= subtotal (9,A1)", "=SUM (A1:B2)", "=LOG10 (100)", "=_xlfn.XLOOKUP(1,A:A,B:B)"].forEach((formula) =>
      assert.equal(excelStoredFormula(formula), null, formula),
    );
  });

  it("refuses range ends on different sheets, unions of values and arrays that are ragged or hold more than constants", () => {
    [
      "=SUM(Data!A1:Sheet1!B1)",
      "=SUM(A1:Data!B1)",
      "=SUM(Jan!A1:Jan:Mar!B2)",
      "=SUM((A1+1) B1)",
      "=Data!TRUE",
      "=SUM('a:b:c'!A1)",
      "=MAKEARRAY(2,2,A1)",
      "=SUM((1,2))",
      "=SUM(A1 1)",
      "={1,NA(),3}",
      "={1;2,3}",
      "={}",
      "={A1}",
      "=SUM(A:INDEX(B1:B2,1))",
      "=A01",
    ].forEach((formula) => assert.equal(excelStoredFormula(formula), null, formula));
  });

  it("writes a number literal past Excel's significant digits as the value Excel reads from it", () => {
    assert.equal(excelStoredFormula("=1234567890123456"), "1234567890123450");
    assert.equal(excelStoredFormula("=1.234567890123456+{-1234567890123456}"), "1.23456789012345+{-1234567890123450}");
    assert.equal(excelStoredFormula("=0.00000000000000012345678901234567"), "1.23456789012345E-16");
    assert.equal(excelStoredFormula("=123456789012345"), "123456789012345");
  });

  it("refuses a 3-D reference no function reads, where this engine's error is its own, and keeps one a function reads", () => {
    [
      "=Jan:Mar!A1",
      "=Jan:Mar!A1+1",
      "=INDEX(Jan:Mar!A1:A2,1)",
      "='Jan:Mar'!A1:B2",
      "=(Jan:Mar!A1)",
      "=SUM(A1)+Jan:Mar!B2",
      '=CONCAT(FALSE:Sheet2!E2,"@")',
    ].forEach((formula) => assert.equal(excelStoredFormula(formula), null, formula));
    ["=SUM(Jan:Mar!A1)", "=MAX(Jan:Mar!A1:B2)", "=SUM(IF(TRUE,Jan:Mar!A1,0))", "=SUM(CHOOSE(1,Jan:Mar!A1,B1))", "=Jan!A1+1"].forEach((formula) =>
      assert.equal(excelStoredFormula(formula), formula.slice(1), formula),
    );
    assert.equal(excelStoredFormula("=STDEV.S(Jan:Mar!A1:B2)"), "_xlfn.STDEV.S(Jan:Mar!A1:B2)");
  });

  it("keeps references, sheet names, ranges and literals as written", () => {
    assert.equal(excelStoredFormula("=SUM(Jan:Mar!A1)+SUM(A:A)+SUM(1:3)+'Q1 ''24'!B2"), "SUM(Jan:Mar!A1)+SUM(A:A)+SUM(1:3)+'Q1 ''24'!B2");
    assert.equal(excelStoredFormula('=IF(A1="XLOOKUP(@#",1,#N/A)'), 'IF(A1="XLOOKUP(@#",1,#N/A)');
    assert.equal(excelStoredFormula('="a""b"&TEXT(A1,"0.0%")'), '"a""b"&TEXT(A1,"0.0%")');
    assert.equal(excelStoredFormula("=IFERROR(1/0,#DIV/0!)"), "IFERROR(1/0,#DIV/0!)");
  });

  it("refuses a reference past Excel's last column or row, or a range whose ends differ in kind", () => {
    [
      "=SUM(ZZZ:ZZZ)",
      "=SUM(1048577:1048577)",
      "=SUM(0:1)",
      "=XFE1",
      "=A1048577",
      "=A0+1",
      "=SUM(A1:XFE2)",
      "=XFE1#",
      "=A1:B",
      "=SUM(A:B2)",
      "=SUM(1:B)",
      "=SUM(Data!A1:3)",
    ].forEach((formula) => assert.equal(excelStoredFormula(formula), null, formula));
    [
      "=SUM(XFD:XFD)",
      "=SUM(1048576:1048576)",
      "=$XFD$1048576",
      "=SUM($A:$B)",
      "=SUM($1:$2)",
      "=SUM(Data!A1:B2)",
      "=SUM(Jan:Mar!A1)",
      "=SUM(INDEX(A1:B2,1,1):B2)",
      "=SUM(A1:INDEX(A1:A3,2))",
    ].forEach((formula) => assert.equal(excelStoredFormula(formula), formula.slice(1), formula));
    assert.equal(excelStoredFormula("=SUM(foo:bar)"), "SUM(FOO:BAR)");
  });

  it("refuses a function Excel lacks, Sheets' and pandas-style ones and a workbook's own", () => {
    ['=SPLIT(A1,",")', "=SPARKLINE(A1:A9)", "=CUMSUM(A1:A9)", "=TO_TEXT(A1)", "=SUM(A1)+MYFUNC(2)", "=ADD(1,2)", "=ARRAYFORMULA(A1:A3*2)"].forEach((formula) =>
      assert.equal(excelStoredFormula(formula), null, formula),
    );
  });

  it("refuses what Excel stores under prefixes this does not write: LET, LAMBDA and their kin", () => {
    ["=LET(x,1,x)", "=LAMBDA(x,x)(1)", "=BYROW(A1:B2,LAMBDA(r,SUM(r)))", "=GROUPBY(A1:A9,B1:B9,SUM)"].forEach((formula) =>
      assert.equal(excelStoredFormula(formula), null, formula),
    );
  });

  it("keeps a defined name only when the file defines it for the formula, written without a sheet", () => {
    const definedNames = new Set(["SALES"]);
    assert.equal(excelStoredFormula("=SUM(Sales)"), null);
    assert.equal(excelStoredFormula("=SUM(sales)*2", { definedNames }), "SUM(sales)*2");
    assert.equal(excelStoredFormula("=SUM(Costs)", { definedNames }), null);
    assert.equal(excelStoredFormula("=SUM(Sheet1!Sales)", { definedNames }), null);
  });

  it("makes every reference absolute when asked, as a defined name's definition is written", () => {
    assert.equal(
      excelStoredFormula("=SUM(A1:B$2, $C3, D:D, 4:4, Data!E5#)", { absoluteReferences: true }),
      "SUM($A$1:$B$2,$C$3,$D:$D,$4:$4,_xlfn.ANCHORARRAY(Data!$E$5))",
    );
    assert.equal(excelStoredFormula("=A1+1"), "A1+1");
  });

  it("writes @ as the call Excel stores it as in a dynamic-array formula, _xlfn.SINGLE", () => {
    assert.equal(excelStoredFormula("=@A1:A3"), "_xlfn.SINGLE(A1:A3)");
    assert.equal(excelStoredFormula("=FLOOR($A3,@$AD$47:$AH$47)"), "FLOOR($A3,_xlfn.SINGLE($AD$47:$AH$47))");
    assert.equal(excelStoredFormula("=@TRANSPOSE(@A1:A3)+-@{1,2}"), "_xlfn.SINGLE(TRANSPOSE(_xlfn.SINGLE(A1:A3)))+-_xlfn.SINGLE({1,2})");
    assert.equal(excelStoredFormula("=(@A:A)*2"), "_xlfn.SINGLE(A:A)*2");
    assert.equal(excelStoredFormula("=SINGLE(A1:A3)"), "_xlfn.SINGLE(A1:A3)");
  });

  it("counts an @ as the call it is written as against Excel's nesting limit", () => {
    assert.equal(
      excelStoredFormula(nestedAts(EXCEL_MAX_NESTED_CALLS)),
      `${"_xlfn.SINGLE(".repeat(EXCEL_MAX_NESTED_CALLS)}A1:A3${")".repeat(EXCEL_MAX_NESTED_CALLS)}`,
    );
    assert.equal(excelStoredFormula(nestedAts(EXCEL_MAX_NESTED_CALLS + 1)), null);
  });

  it("refuses syntax Excel reads otherwise: a trim reference, a name, a # after anything but a cell", () => {
    ["=A1:.A10", "=A1.5", "=foo+1", "=SUM(A1)?", "=#ERROR!", "=SUM(A1:A3)#", "=A1 \\ 2"].forEach((formula) =>
      assert.equal(excelStoredFormula(formula), null, formula),
    );
  });

  it("does not overflow on a long formula or a long quoted run, and writes past Excel's limits as answers", () => {
    assert.equal(excelStoredFormula("=" + "+".repeat(20000) + "1"), null);
    assert.equal(excelStoredFormula("=" + "1+".repeat(20000) + "1"), null);
    assert.equal(excelStoredFormula("=" + "(".repeat(20000) + "1" + ")".repeat(20000)), null);
    assert.equal(excelStoredFormula('="' + '""'.repeat(20000) + '"'), null);
    const longest = "1+".repeat(EXCEL_MAX_FORMULA_LENGTH / 2 - 1) + "11";
    assert.equal(excelStoredFormula(`=${longest}`), longest);
    assert.equal(excelStoredFormula(`=${longest}+1`), null);
  });

  it("keeps a text constant up to Excel's length and functions nested up to Excel's depth", () => {
    const text = "x".repeat(EXCEL_MAX_TEXT_CONSTANT_LENGTH);
    assert.equal(excelStoredFormula(`="${text}"`), `"${text}"`);
    assert.equal(excelStoredFormula(`="${text}x"`), null);
    assert.equal(excelStoredFormula(`={1,"${text}x"}`), null);
    assert.equal(excelStoredFormula(`=${nested(EXCEL_MAX_NESTED_CALLS)}`), nested(EXCEL_MAX_NESTED_CALLS));
    assert.equal(excelStoredFormula(`=${nested(EXCEL_MAX_NESTED_CALLS + 1)}`), null);
  });

  it("refuses a formula Excel could not parse: unclosed, unbalanced, empty or ending on an operator", () => {
    ["=SUM(", '="abc""', "='a''!A1", "=SUM(A1))", "=(1}", '="unclosed', "='sheet", "=", "= ", "=1+", "=A1:", "={1,", "=SUM(A1,", "=Data!"].forEach((formula) =>
      assert.equal(excelStoredFormula(formula), null, formula),
    );
    assert.equal(excelStoredFormula("=(1+2)*{1,2}%"), "(1+2)*{1,2}%");
  });

  it("refuses operators Excel reads otherwise or not at all: doubled, missing an operand, a separator out of brackets", () => {
    [
      "=1**2",
      "=1;2",
      "=*2",
      "=1+*2",
      "=SUM(1+,2)",
      "=(1+)",
      "={1+;2}",
      "=1%%+",
      "=(*1)",
      "=1=<2",
      "=%1",
      "=1,2",
      "=SUM({1;2},3);4",
      "={1,(2;3)}",
      "=:1",
      '=!"x"',
      '="x"1-2',
      '=1"x"',
      '="x":2',
      "=A1:",
      "=1!A1",
      "=Data!",
    ].forEach((formula) => assert.equal(excelStoredFormula(formula), null, formula));
  });

  it("keeps signs, comparisons, percents and empty arguments Excel reads", () => {
    ["=-1", "=+A1", "=1--2", "=2^-1", "=A1<=B1", "=A1<>B1", "=A1>=-1", "=5%*2", "=50%%", "=IF(A1,,1)", "={1,2;3,4}", "=1&-2", "=SUM(A1:B2 B1:C3)"].forEach(
      (formula) => assert.equal(excelStoredFormula(formula), formula.slice(1), formula),
    );
  });

  it("writes Excel's spelling: no layout spaces, brackets only where precedence needs them", () => {
    [
      ["=-(1)", "-1"],
      ["=(A1:B2) (B1:C3)", "A1:B2 B1:C3"],
      ["=SUM( A1 , 2 )", "SUM(A1,2)"],
      ["=SUM(A1 :B2)", "SUM(A1:B2)"],
      ["=((1+2))*3", "(1+2)*3"],
      ["=1-(2-3)", "1-(2-3)"],
      ["=(1-2)-3", "1-2-3"],
      ["=2^(3^2)", "2^(3^2)"],
      ["=(-2)^2", "-2^2"],
      ["=-(2^2)", "-(2^2)"],
      ["=SUM((A1,B1))", "SUM((A1,B1))"],
      ["=SUM(((A1,B1),C1))", "SUM(((A1,B1),C1))"],
      ["=jis(A1)", "DBCS(A1)"],
      ["=SUM((A1,B1) C1)", "SUM((A1,B1) C1)"],
      ["=2*3^2", "2*3^2"],
      ["=1&2+3", "1&2+3"],
      ["=$a$1+b$2", "$A$1+B$2"],
      ["={1,-2.5E-3;TRUE,#n/a}", "{1,-2.5E-3;TRUE,#N/A}"],
    ].forEach(([formula = "", stored]) => assert.equal(excelStoredFormula(formula), stored, formula));
  });

  it("does not throw on malformed text", () => {
    ['="unclosed', "='sheet", "=SUM(", "=", "", "=((", "=#", "=!A1"].forEach((formula) => assert.doesNotThrow(() => excelStoredFormula(formula), formula));
  });
});

describe("formulaTokens", () => {
  it("joins back to the text it read, whatever the text", () => {
    ["=SUM(A1:B2)", '="a""b"&\'x y\'!A1', "=1.5E-3+.5%", '="unclosed', "=@#!{};~`"].forEach((text) =>
      assert.equal(
        formulaTokens(text)
          .map((token) => token.text)
          .join(""),
        text,
      ),
    );
  });
});

describe("excelFunctionNames", () => {
  it("names only functions this engine has", () => {
    const missing = [...EXCEL_FUNCTION_NAMES, ...PREFIXED_FUNCTION_NAMES, ...WORKSHEET_ONLY_FUNCTION_NAMES].filter((name) => !functionRegistry.isBuiltIn(name));
    assert.deepEqual(missing, []);
  });

  it("prefixes only Excel's functions", () => {
    assert.deepEqual(
      [...PREFIXED_FUNCTION_NAMES, ...WORKSHEET_ONLY_FUNCTION_NAMES].filter((name) => !EXCEL_FUNCTION_NAMES.has(name)),
      [],
    );
  });

  it("saves each of Excel's functions in exactly one spelling: bare, _xlfn. or _xlfn._xlws.", () => {
    const spellings = [BARE_FUNCTION_NAMES, [...PREFIXED_FUNCTION_NAMES], [...WORKSHEET_ONLY_FUNCTION_NAMES]].flat();
    assert.equal(new Set(spellings).size, spellings.length);
    assert.deepEqual(spellings.toSorted(), [...EXCEL_FUNCTION_NAMES]);
  });

  it("lists the bare names in the order the full list is kept in", () => {
    assert.deepEqual(BARE_FUNCTION_NAMES, BARE_FUNCTION_NAMES.toSorted());
  });
});
