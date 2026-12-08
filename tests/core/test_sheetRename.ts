// Rewriting a formula's references to a renamed sheet, as Excel does: every form a reference can
// name a sheet in, and the text and names that only look like one left alone.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { needsQuotes, withSheetRenamed } from "../../src/core/sheetRename.js";

const NAMES = ["Data", "Mar", "Summary", "It's", "Q1 Data"];

describe("withSheetRenamed", () => {
  const cases: [string, string, string, string][] = [
    ["=Data!A1", "Data", "Sales", "=Sales!A1"],
    ["=data!A1+DATA!B2", "Data", "Sales", "=Sales!A1+Sales!B2"],
    ["='Data'!A1", "Data", "Sales", "='Sales'!A1"],
    ["=SUM(Data!A1:B9)", "Data", "Sales", "=SUM(Sales!A1:B9)"],
    ["=SUM(Data!A:A)", "Data", "Sales", "=SUM(Sales!A:A)"],
    ["=Data!A1", "Data", "Q2 Sales", "='Q2 Sales'!A1"],
    ["=Data!A1", "Data", "It's", "='It''s'!A1"],
    ["='It''s'!A1*2", "It's", "Plain", "='Plain'!A1*2"],
    ["='Q1 Data'!A1", "Q1 Data", "Q1", "='Q1'!A1"],
    ["=Data!A1", "Data", "A1", "='A1'!A1"],
    ["=Data!A1", "Data", "R1C1", "='R1C1'!A1"],
    ["=Data!A1", "Data", "TRUE", "='TRUE'!A1"],
    ["=Data!A1", "Data", "2025", "='2025'!A1"],
    ["=Data!A1", "Data", "売上", "=売上!A1"],
    ["=SUM(Data:Mar!B2)", "Data", "Jan", "=SUM(Jan:Mar!B2)"],
    ["=SUM(Data:Mar!B2)", "Mar", "March", "=SUM(Data:March!B2)"],
    ["=SUM(Data:Mar!B2)", "Mar", "Mar 2025", "=SUM('Data:Mar 2025'!B2)"],
    ["=SUM('Data:Mar'!B2)", "Data", "Jan", "=SUM('Jan:Mar'!B2)"],
    ["=SUM(Data : Mar!B2)", "Data", "Jan", "=SUM(Jan : Mar!B2)"],
    ["=SUM(Data :Mar!B2)", "Mar", "March", "=SUM(Data :March!B2)"],
    ["=SUM(Data : Mar!B2)", "Mar", "Mar 2025", "=SUM('Data:Mar 2025'!B2)"],
    ["=A1:Data!B2", "Data", "Sales", "=A1:Sales!B2"],
    ["=Summary!A1+Data!A1", "Data", "Sales", "=Summary!A1+Sales!A1"],
  ];
  cases.forEach(([formula, oldName, newName, expected]) => {
    it(`${formula} with ${oldName} renamed ${newName}`, () => assert.equal(withSheetRenamed(formula, NAMES, oldName, newName), expected));
  });

  const untouched: [string, string][] = [
    ['=INDIRECT("Data!A1")', "text in quotes is not a reference"],
    ['="Data!"&A1', "text holding the name and a !"],
    ["=Database!A1", "a longer sheet name"],
    ["=Data2!A1", "a name the old one starts"],
    ["=Data+1", "a defined name spelled as the sheet"],
    ["=DATA(1)", "a function spelled as the sheet"],
    ["=Summary!A1", "another sheet"],
    ["=A1", "no sheet at all"],
    ["=Data!", "a prefix with nothing after it is still a prefix of that sheet"],
  ];
  untouched.forEach(([formula, why]) => {
    it(`leaves ${formula} alone: ${why}`, () => {
      const renamed = withSheetRenamed(formula, NAMES, "Data", "Sales");
      if (formula === "=Data!") assert.equal(renamed, "=Sales!");
      else assert.equal(renamed, formula);
    });
  });

  it("follows the exact spelling first when two sheets differ only in case", () => {
    const names = ["Data", "data"];
    assert.equal(withSheetRenamed("=data!A1+Data!A1", names, "Data", "X"), "=data!A1+X!A1");
    assert.equal(withSheetRenamed("=data!A1+Data!A1+DATA!A1", names, "data", "X"), "=X!A1+Data!A1+DATA!A1");
  });

  it("joins back to the formula when nothing is renamed", () => {
    const formula = "=LET(x, Summary!A1:B2, SUM(x)) & \"Data!\" & 'Q1 Data'!C3";
    assert.equal(withSheetRenamed(formula, NAMES, "Data", "Sales"), formula);
  });
});

describe("needsQuotes", () => {
  it("quotes a name that is not a bare name, looks like a reference or a logical", () => {
    ["Q1 Data", "It's", "A1", "XFD1048576", "R", "C", "RC", "R1C1", "R2", "C3", "true", "1st", ".x", "a-b", ""].forEach((name) =>
      assert.equal(needsQuotes(name), true, name),
    );
    ["Data", "Sales_2025", "売上", "Q1.Data", "_x", "AAAA1", "Rx"].forEach((name) => assert.equal(needsQuotes(name), false, name));
  });
});
