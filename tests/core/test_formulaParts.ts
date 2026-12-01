// Which parts of a formula an explanation shows the values of, decided from the text alone.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { formulaParts } from "../../src/core/formulaParts.js";

describe("formulaParts", () => {
  it("is the calls written at the top of a formula", () => {
    assert.deepEqual(formulaParts("=SUM(B2:B13)/COUNT(B2:B13)"), ["SUM(B2:B13)", "COUNT(B2:B13)"]);
    assert.deepEqual(formulaParts("=(SUM(A:A)-B1)/MAX(C1,1)"), ["SUM(A:A)", "MAX(C1,1)"]);
    assert.deepEqual(formulaParts("=ROW()+COUNTBLANK(C:C)"), ["ROW()", "COUNTBLANK(C:C)"]);
  });

  it("is a lone call's arguments that are calculations", () => {
    assert.deepEqual(formulaParts("=IFERROR(VLOOKUP(A2,Data!A:B,2,FALSE),0)"), ["VLOOKUP(A2,Data!A:B,2,FALSE)"]);
    assert.deepEqual(formulaParts('=IF(A1>0,A1*2,B1&"x")'), ["A1>0", "A1*2", 'B1&"x"']);
    assert.deepEqual(formulaParts("=ROUND(SUM(A1:A3)/3, 2)"), ["SUM(A1:A3)/3"]);
  });

  it("leaves out literals, sole references and array constants", () => {
    const literals = [
      '"text"',
      '"a""b"',
      "12",
      "-1.5e3",
      "50%",
      "TRUE",
      "false",
      "#N/A",
      "#DIV/0!",
      "{1,2;3,4}",
      "A1",
      "$B$2",
      "Data!A:B",
      "'Q1 Data'!C3:D9",
      "1:3",
      "",
    ];
    assert.deepEqual(formulaParts(`=CHOOSE(1,${literals.join(",")})`), []);
  });

  it("leaves out a bare name: a function handed to another, or a name bound elsewhere", () => {
    assert.deepEqual(formulaParts("=GROUPBY(A2:A9,B2:B9,SUM)"), []);
    assert.deepEqual(formulaParts("=ROLLING(B2:B9,3,AVERAGE)+MAX(B2:B9)"), ["ROLLING(B2:B9,3,AVERAGE)", "MAX(B2:B9)"]);
    assert.deepEqual(formulaParts("=IFERROR(Total_2,SUM(A1:A3))"), ["SUM(A1:A3)"]);
  });

  it("never gives the whole formula, whose value is the cell's", () => {
    assert.deepEqual(formulaParts("=VLOOKUP(A2,Data!A:B,2,FALSE)"), []);
    assert.deepEqual(formulaParts("=TODAY()"), []);
    assert.deepEqual(formulaParts("=A1+B1"), []);
    assert.deepEqual(formulaParts("=5"), []);
  });

  it("gives nothing in a formula that binds names, which mean nothing outside it", () => {
    assert.deepEqual(formulaParts("=LET(x,A1,x*2)"), []);
    assert.deepEqual(formulaParts("=MAP(A1:A3,LAMBDA(v,v*2))"), []);
    assert.deepEqual(formulaParts("=SUM(A1:A3)+let (x,1,x)"), []);
  });

  it("is not fooled by a call or a name written inside text", () => {
    assert.deepEqual(formulaParts('=IF(A1="SUM(B1)",1,LEN(B1))'), ['A1="SUM(B1)"', "LEN(B1)"]);
    assert.deepEqual(formulaParts('=LEN("LET(x")+LEN(A1)'), ['LEN("LET(x")', "LEN(A1)"]);
  });

  it("reads a formula without `=`, an empty one and one that does not close", () => {
    assert.deepEqual(formulaParts("SUM(A1)+MAX(B1)"), ["SUM(A1)", "MAX(B1)"]);
    assert.deepEqual(formulaParts("="), []);
    assert.deepEqual(formulaParts(""), []);
    assert.deepEqual(formulaParts("=SUM(A1"), []);
  });
});
