import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { importedFormula } from "../../src/core/xlsxFormulaImport.js";
import { excelStoredFormula } from "../../src/vue/xlsxFormula.js";
import { formulaTokens } from "../../src/engine/formulaTokens.js";
import { expression } from "../engine/formulaGenerator.js";
import { pick, seededRandom, type Random } from "../engine/seededRandom.js";

const NO_NAMES: ReadonlySet<string> = new Set();
const read = (stored: string, names: ReadonlySet<string> = NO_NAMES): string => {
  const imported = importedFormula(stored, names);
  return "formula" in imported ? imported.formula : `blocked: ${imported.blocker} ${imported.names.join(",")}`;
};

describe("importedFormula: a stored formula in this engine's spelling", () => {
  it("drops the prefixes Excel stores newer names under", () => {
    assert.equal(read("_xlfn.XLOOKUP(A1,B:B,C:C)"), "=XLOOKUP(A1,B:B,C:C)");
    assert.equal(read("_xlfn._xlws.FILTER(A3:A12,B3:B12>20)"), "=FILTER(A3:A12,B3:B12>20)");
    assert.equal(read("_xlfn.LET(_xlpm.x,2,_xlpm.x*3)"), "=LET(x,2,x*3)");
    assert.equal(read("_xlfn.BYROW(A1:B2,_xlfn.LAMBDA(_xlpm.r,SUM(_xlpm.r)))"), "=BYROW(A1:B2,LAMBDA(r,SUM(r)))");
    assert.equal(read("_xlfn.MAP(A1:A3,_xleta.ABS)"), "=MAP(A1:A3,ABS)");
    assert.equal(read("_xlfn.stdev.s(a1:a3)"), "=stdev.s(a1:a3)");
  });

  it("leaves text, sheet names and the rest of the formula as written", () => {
    assert.equal(read('IF(A1="_xlfn.X",1,0)'), '=IF(A1="_xlfn.X",1,0)');
    assert.equal(read("SUM('_xlfn.data'!A1:B2)+Data!C1"), "=SUM('_xlfn.data'!A1:B2)+Data!C1");
    assert.equal(read("_xlfn.Data!A1+_xlfn._xlws.SORT(_xlfn.Data!B1:B3)"), "=_xlfn.Data!A1+SORT(_xlfn.Data!B1:B3)");
    assert.equal(read("SUM(_xlfn.Data:Sheet3!A1)"), "=SUM(_xlfn.Data:Sheet3!A1)");
    assert.equal(read("1 + 2"), "=1 + 2");
    assert.equal(read('"a""b"&#N/A'), '="a""b"&#N/A');
  });

  it("writes ANCHORARRAY of a cell as its spill operator, and SINGLE of a reference as @", () => {
    assert.equal(read("SUM(_xlfn.ANCHORARRAY(A2))"), "=SUM(A2#)");
    assert.equal(read("_xlfn.ANCHORARRAY('My data'!$B$2)*2"), "='My data'!$B$2#*2");
    assert.equal(read("_xlfn.SINGLE(A1:A5)+_xlfn.SINGLE(Data!B1)"), "=@A1:A5+@Data!B1");
    assert.equal(read("_xlfn.SINGLE(1:1)+_xlfn.SINGLE($A:$B)+_xlfn.SINGLE('My d'!$3:$4)"), "=@1:1+@$A:$B+@'My d'!$3:$4");
    assert.equal(read("_xlfn.ANCHORARRAY(A:A)+_xlfn.SINGLE(A:1)"), "=ANCHORARRAY(A:A)+SINGLE(A:1)");
    assert.equal(read("_xlfn.SINGLE( A1:A5 )+_xlfn.ANCHORARRAY(A1 )*2"), "=@A1:A5+A1#*2");
    assert.equal(read("_xlfn.SINGLE( A1 : A5 )+_xlfn.SINGLE(Data ! B1)+_xlfn.SINGLE( 1 : 1 )"), "=@A1:A5+@Data!B1+@1:1");
    assert.equal(read("_xlfn.SINGLE(A1 A5)+_xlfn.SINGLE((A1))+_xlfn.SINGLE(A1:A5"), "=SINGLE(A1 A5)+SINGLE((A1))+SINGLE(A1:A5");
    assert.equal(read("SUM(_xlfn.ANCHORARRAY(OFFSET(A1,1,1)))"), "=SUM(ANCHORARRAY(OFFSET(A1,1,1)))");
    assert.equal(read("_xlfn.ANCHORARRAY(A1:B2)"), "=ANCHORARRAY(A1:B2)");
    assert.equal(read("_xlfn.SINGLE(A1:A5*2)"), "=SINGLE(A1:A5*2)");
    assert.equal(read("_xlfn.ANCHORARRAY()"), "=ANCHORARRAY()");
    assert.equal(read("_xlfn.SINGLE(1)"), "=SINGLE(1)");
  });

  it("refuses a formula reading another workbook, an Excel table or a defined name", () => {
    assert.equal(read("[1]Sheet1!A1+1"), "blocked: external ");
    assert.equal(read("SUM('[2]My data'!A1:A3)"), "blocked: external ");
    assert.equal(read("SUM(Sales[Amount])"), "blocked: table ");
    assert.equal(read("Sales[[#This Row],[Qty]]*2"), "blocked: table ");
    assert.equal(read('"[1]"&A1'), '="[1]"&A1');
    const names = new Set(["RATE", "TAX.ID"]);
    assert.equal(read("B2*Rate+rate+Tax.Id", names), "blocked: name Rate,rate,Tax.Id");
    assert.equal(read("_xlfn.LET(_xlpm.rate,2,_xlpm.rate)", names), "=LET(rate,2,rate)");
    assert.equal(read("Rate!A1+1", names), "=Rate!A1+1");
    assert.equal(read("SUM(Rate:Sheet3!A1)", names), "=SUM(Rate:Sheet3!A1)");
    assert.equal(read("RATE(0.1,0.05,10)+_xlfn.RATE(1,2,3)", names), "=RATE(0.1,0.05,10)+RATE(1,2,3)");
    assert.equal(read("TAX.ID(1)", names), "blocked: name TAX.ID");
  });
});

/** `formula`'s stored spelling as Excel could write it: each call's name behind one or two prefixes. */
function withStoredPrefixes(formula: string, random: Random): string {
  const tokens = formulaTokens(formula);
  return tokens
    .map((token, index) => {
      const calls = token.kind === "word" && tokens[index + 1]?.text === "(";
      return calls ? `${pick(random, ["", "_xlfn.", "_xlfn._xlws."])}${token.text}` : token.text;
    })
    .join("");
}

describe("importedFormula over generated formulas", () => {
  const SEED = 1081;
  const CASES = 3000;
  const random = seededRandom(SEED);
  const SPILLED = ["A1#", "$B$2#", "Sheet2!C3#", "'My Sheet'!D4#"];
  const SPILL_SHARE = 0.3;
  const spilled = (formula: string): string => (random() < SPILL_SHARE ? `SUM(${pick(random, SPILLED)})+${formula}` : formula);
  const formulas = Array.from({ length: CASES }, () => spilled(expression(random)));

  it(`reads back each formula behind any prefixes (seed ${SEED})`, () => {
    formulas.forEach((formula) => assert.equal(read(withStoredPrefixes(formula, random)), `=${formula}`, formula));
  });

  it(`reads back every formula the Excel download writes (seed ${SEED})`, () => {
    const written = formulas.map((formula) => ({ formula, stored: excelStoredFormula(`=${formula}`) }));
    const kept = written.filter((entry): entry is { formula: string; stored: string } => entry.stored !== null);
    assert.ok(kept.length > CASES / 2, `only ${kept.length} written`);
    // The download writes from a parse, so redundant parentheses may go: what it writes must read back to a formula it writes the same way.
    kept.forEach(({ stored }) => assert.equal(excelStoredFormula(read(stored)), stored, stored));
  });
});
