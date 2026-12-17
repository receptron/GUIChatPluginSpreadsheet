import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { excelFormulaOfOds, excelReference } from "../../src/core/odsFormula.js";
import { pick, seededRandom, type Random } from "./seededRandom.js";

const READ: readonly [string, string][] = [
  ["of:=SUM([.A1:.B2])", "SUM(A1:B2)"],
  ["of:=[.$A$1]+[.A$2]+[.$B3]", "$A$1+A$2+$B3"],
  ["of:=[$Data.B4]+[Data.C5]", "Data!B4+Data!C5"],
  ["of:=SUM([$'My Sheet'.A1:.B2])", "SUM('My Sheet'!A1:B2)"],
  ["of:=[$'O''Brien'.A1]", "'O''Brien'!A1"],
  ["of:=SUM([$Data.A1:$Sheet3.B2])", "SUM(Data:Sheet3!A1:B2)"],
  ["of:=SUM([$'My Sheet'.A1:$Sheet3.B2])", "SUM('My Sheet:Sheet3'!A1:B2)"],
  // A 3-D reference to one cell, as LibreOffice writes and reads it; a chain after it keeps its own corners.
  ["of:=SUM([$Data.C2:$Other.C2])", "SUM(Data:Other!C2)"],
  ["of:=SUM([$Data.C2:Other.C2])", "SUM(Data:Other!C2)"],
  ["of:=SUM([$Data.C2:$Other.C2]:[.C2:.D3])", "SUM(Data:Other!C2:C2:D3)"],
  ["of:=[$FALSE.C2:$'My Sheet'.C2]:[.C2]:[.D3]*[.D1]", "'FALSE:My Sheet'!C2:C2:D3*D1"],
  ["of:=SUM([$Data.$C$2:Other.C2])", "SUM(Data:Other!$C$2:C2)"],
  ["of:=SUM([$Data.C2:$data.C2])", "SUM(Data!C2:C2)"],
  ["of:=SUM([$Data.A:$Other.A])+SUM([$Data.3:$Other.3])", "SUM(Data:Other!A:A)+SUM(Data:Other!3:3)"],
  ["of:=SUM([.A:.C])+SUM([.$2:.3])", "SUM(A:C)+SUM($2:3)"],
  ["of:=SUM([$Data.A:.A])", "SUM(Data!A:A)"],
  ['of:=IF([.A1];"a;b|c~d!e";"q""r")', 'IF(A1,"a;b|c~d!e","q""r")'],
  ["of:={1;2|3;4}", "{1,2;3,4}"],
  ["of:=SUM(([.A1]~[.B2]))", "SUM((A1,B2))"],
  ["of:=SUM([.A1:.C3]![.B2:.B5])", "SUM(A1:C3 B2:B5)"],
  ["of:=COM.MICROSOFT.CEILING.MATH([.A1])+LEGACY.NORMSDIST(1)", "CEILING.MATH(A1)+NORMSDIST(1)"],
  ["of:=FORMULA([.A1])&FDIST(1;2;3)&FINV(0.5;2;3)&SKEWP(1;2)", "FORMULATEXT(A1)&F.DIST(1,2,3)&F.INV(0.5,2,3)&SKEW.P(1,2)"],
  ["of:=IFERROR(#N/A;#DIV/0!)", "IFERROR(#N/A,#DIV/0!)"],
  ["of:=Rate*2", "Rate*2"],
  ["of:=[.a1]&[$other.a1]&SUM([.b2:.c3])", "A1&other!A1&SUM(B2:C3)"],
  // Sheet names as LibreOffice writes them: one with a dot quoted, others bare, letters of any script.
  ["of:=[$'Data.2024'.A1]+[$基準.A1]+[$Data_x.A1]", "Data.2024!A1+基準!A1+Data_x!A1"],
  ["of:=FORMULA+1", "FORMULA+1"],
  ["of:=TRUE()", "TRUE()"],
  ["of:==[.A1]", "A1"],
  ["=[.A1]*2", "A1*2"],
  ["ooow:=[.A1]", "A1"],
  ["msoxl:=SUM(A1:B2,'X Y'!C3)", "SUM(A1:B2,'X Y'!C3)"],
  ["of:=1.5E+3%", "1.5E+3%"],
];

const UNREADABLE: readonly string[] = [
  "of:=['file:///C:/books/other.ods'#$Sheet1.A1]",
  "of:=[.#REF!]",
  "of:=[$#REF!.A1]",
  "of:=SUM([.A1:.B])",
  "of:=SUM([.A1:$Data.B2])",
  'of:="unclosed',
  "of:=[.A1",
  "of:=SUM(A1])",
  "of:=Table1[[#This Row];[Amount]]",
  "of:=[.A1:.B2:.C3]",
  "of:=",
  "of:= ",
  "",
];

describe("excelFormulaOfOds: an OpenFormula in Excel's syntax", () => {
  it("writes references, separators, operators, literals and renamed functions as Excel does", () => {
    READ.forEach(([stored, excel]) => assert.equal(excelFormulaOfOds(stored), excel, stored));
  });

  it("answers null for what it cannot read, never a guess", () => {
    UNREADABLE.forEach((stored) => assert.equal(excelFormulaOfOds(stored), null, stored));
  });
});

describe("excelFormulaOfOds on quotes that never close", () => {
  // Each of these took exponential time in a backtracking reference pattern; they must answer at once.
  const QUOTES = 5000;
  it("answers null without backtracking over a run of quotes in a bracket", () => {
    ["'" + "''".repeat(QUOTES), "''".repeat(QUOTES) + "'", "'a'".repeat(QUOTES) + "'"].forEach((inside) =>
      assert.equal(excelFormulaOfOds(`of:=[${inside}`), null),
    );
    assert.equal(excelFormulaOfOds(`of:=[$'${"''".repeat(QUOTES)}'.A1]`), `'${"''".repeat(QUOTES)}'!A1`);
  });
});

describe("excelReference: the inside of a bracketed reference", () => {
  it("reads a cell, a range, whole columns and rows, on this sheet or another", () => {
    assert.equal(excelReference(".A1"), "A1");
    assert.equal(excelReference("$Data.$A$1:.B$2"), "Data!$A$1:B$2");
    assert.equal(excelReference("Data.A1:Data.B2"), "Data!A1:B2");
    assert.equal(excelReference("'1st'.A1"), "'1st'!A1");
    assert.equal(excelReference("'TRUE'.A1"), "'TRUE'!A1");
    assert.equal(excelReference(".a1:.$b$2"), "A1:$B$2");
    assert.equal(excelReference("$other.xfd1:.c"), null);
    assert.equal(excelReference("$Data.a1:$data.b2"), "Data!A1:B2");
  });

  it("refuses ends of different kinds, a sheet only on the second end, and malformed text", () => {
    ["", ".", ".A1:.1", ".A:.1", ".A1:$Data.B2", "Data", ".1a", "$.a1", "'Data.A1", ".A1:", ":.A1"].forEach((inside) =>
      assert.equal(excelReference(inside), null, inside),
    );
  });
});

// Generated: formulas built in both spellings at once, references and literals joined by operators, the
// literals holding every character the conversion changes outside them.
const SEED = 20241209;
const CASES = 2000;
const MAX_ROW = 1048576;
const SHEETS: readonly [string, string][] = [
  ["", ""],
  ["$Data", "Data!"],
  ["Data", "Data!"],
  ["$'My Sheet'", "'My Sheet'!"],
  ["$'O''Brien'", "'O''Brien'!"],
];
const LITERALS = ['"a;b"', '"x|y"', '"t~u"', '"q""r"', '"x!y"', '"[.A1]"', '""', "#N/A", "1.5"];
const OPERATORS = ["+", "&", "=", "<>", "*"];

/** One reference in both spellings: OpenFormula, then Excel. */
function generatedReference(random: Random): [string, string] {
  const [odsSheet, excelSheet] = pick(random, SHEETS);
  const dollar = (): string => (random() < 0.3 ? "$" : "");
  const first = `${dollar()}${pick(random, ["A", "B", "XFD"])}${dollar()}${1 + Math.floor(random() * MAX_ROW)}`;
  const last = `${dollar()}${pick(random, ["C", "AA"])}${dollar()}${1 + Math.floor(random() * MAX_ROW)}`;
  const spelled = (address: string): string => (random() < 0.3 ? address.toLowerCase() : address);
  return random() < 0.5
    ? [`[${odsSheet}.${spelled(first)}]`, `${excelSheet}${first}`]
    : [`[${odsSheet}.${spelled(first)}:.${spelled(last)}]`, `${excelSheet}${first}:${last}`];
}

/** A formula of references, literals and calls in both spellings. */
function generatedFormula(random: Random): [string, string] {
  const parts = Array.from({ length: 1 + Math.floor(random() * 4) }, (): [string, string] => {
    if (random() < 0.5) return generatedReference(random);
    const literal = pick(random, LITERALS);
    if (random() < 0.5) return [literal, literal];
    const [ods, excel] = generatedReference(random);
    return [`SUM(${ods};${literal})`, `SUM(${excel},${literal})`];
  });
  const joined = (side: 0 | 1): string => parts.map((part, index) => `${index > 0 ? OPERATORS[index % OPERATORS.length] : ""}${part[side]}`).join("");
  return [`of:=${joined(0)}`, joined(1)];
}

describe("excelFormulaOfOds over generated formulas", () => {
  it(`gives the Excel spelling built alongside (seed ${SEED})`, () => {
    const random = seededRandom(SEED);
    Array.from({ length: CASES }, () => generatedFormula(random)).forEach(([ods, excel]) => assert.equal(excelFormulaOfOds(ods), excel, ods));
  });
});
