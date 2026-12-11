// A defined name holding a relative reference reads, in Excel, from the cell that uses it; such a name is not kept.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { holdsRelativeReference } from "../../src/core/relativeNameReferences.js";

describe("holdsRelativeReference", () => {
  it("finds a cell, range, column span or row span missing a $ on either part", () => {
    [
      "Sheet1!A1",
      "Sheet1!$A1",
      "Sheet1!A$1",
      "$A$1:B2",
      "Data!A:A",
      "Data!$A:C",
      "Data!1:1",
      "Data!$1:3",
      "SUM(B2)",
      "'My data'!C3*2",
      "A : C",
      "1 : 3",
      "$A : C",
    ].forEach((stored) => assert.equal(holdsRelativeReference(stored), true, stored));
  });

  it("passes absolute references, constants, text, sheet names, function calls and LAMBDA parameters", () => {
    [
      "Sheet1!$A$1",
      "Sheet1!$A$1:$B$2",
      "Data!$A:$A",
      "Data!$1:$3",
      "0.5",
      '"A1"',
      "#REF!",
      "Sheet1!#REF!",
      "A1!$B$2",
      "Sheet1:Sheet3!$A$1",
      "LOG10($A$1)",
      "_xlfn.LAMBDA(_xlpm.x,_xlpm.x*2)",
      "TaxRate*Qty",
      "",
    ].forEach((stored) => assert.equal(holdsRelativeReference(stored), false, stored));
  });

  it("reads a long definition in one pass", () => {
    const terms = 20_000;
    const long = Array.from({ length: terms }, () => "$A$1").join("+");
    assert.equal(holdsRelativeReference(long), false);
    assert.equal(holdsRelativeReference(`${long}+B2`), true);
  });
});
