// A workbook's defined names in presentSpreadsheet's reply: each usable name and what it refers to, the names that
// cannot be used with why, the circular ones; and explain, dependents and every calculation reading through names.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { NAMES_LISTED, nameListing, nameListingNote } from "../../src/core/definedNameNotes.js";
import { toEngineSheet } from "../../src/core/engineSheets.js";
import { explainCells } from "../../src/core/explainCells.js";
import { dependentCells } from "../../src/core/dependentCells.js";
import { calculatedRange } from "../../src/core/rangeValues.js";
import { calculationErrors } from "../../src/core/calculationErrors.js";
import { sensitivityCells } from "../../src/core/sensitivityCells.js";
import { executeSpreadsheet } from "../../src/core/plugin.js";
import { csvFileOf } from "../../src/vue/csvDownload.js";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";
import type { DefinedNameSpec } from "../../src/engine/definedNames.js";
import { sheet, type Written } from "./writtenSheet.js";

const named = (name: string, rows: Written[][], names: DefinedNameSpec[]): SpreadsheetSheet => ({ ...sheet(name, rows), names });

const WORKBOOK = (): SpreadsheetSheet[] => [
  named(
    "Inputs",
    [
      ["Rate", 0.1],
      ["Sales", 100],
      ["", 200],
    ],
    [
      { name: "TaxRate", refersTo: "=Inputs!$B$1" },
      { name: "Sales", refersTo: "=$B$2:$B$3" },
      { name: "Local", refersTo: "=1", scope: "sheet" },
    ],
  ),
  sheet("Report", [["=SUM(Sales)*(1+TaxRate)", "=Missing"]]),
];

describe("the reply's list of defined names", () => {
  it("lists each name with what it refers to, a sheet name with its sheet, a sheetless reference on its sheet", () => {
    assert.deepEqual(nameListing(WORKBOOK()).listed, ["TaxRate = Inputs!$B$1", "Sales = Inputs!$B$2:$B$3", "Local (sheet Inputs) = 1"]);
    assert.match(nameListingNote(nameListing(WORKBOOK())), /^ Defined names: TaxRate = Inputs!\$B\$1; Sales = /);
  });

  it("says nothing for a workbook without names", () => {
    assert.equal(nameListingNote(nameListing([sheet("S", [[1]])])), "");
  });

  it("names the ones that cannot be used, with why, and entries not shaped as a name", () => {
    const sheets: SpreadsheetSheet[] = [
      named(
        "S",
        [[1]],
        [
          { name: "A1", refersTo: "=1" },
          { name: "ok", refersTo: "=2" },
          { name: "OK", refersTo: "=3" },
        ],
      ),
      { ...sheet("T", [[1]]), names: JSON.parse('[{"name": "x"}]') },
    ];
    const { problems } = nameListing(sheets);
    assert.equal(problems.length, 3);
    assert.match(problems[0] ?? "", /^sheet "T": 1 entry is not/);
    assert.match(problems[1] ?? "", /^A1 on sheet "S" \(a name cannot read as a cell reference/);
    assert.match(problems[2] ?? "", /^OK on sheet "S" \(OK is defined twice in the workbook\)/);
    assert.match(nameListingNote(nameListing(sheets)), /These names could not be used, and formulas using them show #NAME\?/);
  });

  it("names the circular ones and not a LAMBDA that calls itself", () => {
    const sheets = [
      named(
        "S",
        [[1]],
        [
          { name: "Ping", refersTo: "=Pong+1" },
          { name: "Pong", refersTo: "=Ping" },
          { name: "Factorial", refersTo: "=LAMBDA(n, IF(n<2, 1, n*Factorial(n-1)))" },
          { name: "UsesFact", refersTo: "=Factorial(3)" },
          { name: "Broken", refersTo: "=#REF!" },
          { name: "UsesPing", refersTo: "=Ping" },
        ],
      ),
    ];
    assert.deepEqual(nameListing(sheets).circular, ["Ping", "Pong"]);
    assert.match(nameListingNote(nameListing(sheets)), /refer to themselves, and formulas using them show #REF!: Ping; Pong\.$/);
  });

  it("lists at most NAMES_LISTED names and counts the rest", () => {
    const names = Array.from({ length: NAMES_LISTED + 2 }, (_, index) => ({ name: `name_${index}`, refersTo: `=${index}` }));
    assert.match(nameListingNote(nameListing([named("S", [[1]], names)])), /; and 2 more\.$/);
    const refused = Array.from({ length: NAMES_LISTED + 3 }, (_, index) => ({ name: `A${index + 1}`, refersTo: "=1" }));
    assert.match(nameListingNote(nameListing([named("S", [[1]], refused)])), /; and 3 more\.$/);
  });
});

describe("a calculation of the stored workbook", () => {
  it("carries the names to the engine, and leaves a sheet without names as it was", () => {
    assert.deepEqual(toEngineSheet(sheet("S", [[1]])), { name: "S", data: [[{ v: 1 }]] });
    assert.equal(toEngineSheet(WORKBOOK()[0] ?? sheet("S", [])).names?.length, 3);
  });

  it("downloads a sheet as CSV with the values its names give", () => {
    const file = csvFileOf(WORKBOOK(), 1, "T", { customFunctions: NO_CUSTOM_FUNCTIONS, preferDDMMYYYY: false, withFormulas: false });
    assert.match(file?.text ?? "", /^\uFEFF330,#NAME\?/);
  });

  it("reads a range through its names, and reports a formula using an undefined name", () => {
    assert.deepEqual(calculatedRange(WORKBOOK(), "Report!A1:A1"), [[330]]);
    assert.deepEqual(calculationErrors(WORKBOOK()).samples, ["Report!B1 = #NAME? (=Missing)"]);
  });

  it("names the cell an error starts from when another cell takes it through a name", () => {
    const book = [{ name: "S", data: [["=NA()", "=Bad"]], names: [{ name: "Bad", refersTo: "=A1" }] }];
    const errors = calculationErrors(book);
    assert.equal(errors.originCount, 1);
    assert.deepEqual(errors.origins, ["S!A1 = #N/A (=NA()), which 1 other formula cell(s) take their error from"]);
  });

  it("runs a data table over a formula that reads its input through a name", () => {
    const book = [{ name: "S", data: [[5, "=Rate*10"]], names: [{ name: "Rate", refersTo: "=S!$A$1" }] }];
    assert.match(sensitivityCells(book, [{ cells: ["B1"], inputs: [{ cell: "A1", values: [2] }] }])[0] ?? "", /S!A1 = 2: S!B1 = 20$/);
  });

  it("explains a formula through its names, listing the cells they refer to", () => {
    const [explained = ""] = explainCells(WORKBOOK(), ["Report!A1"]);
    assert.match(explained, /^Report!A1 = 330, from =SUM\(Sales\)\*\(1\+TaxRate\)\. It reads Inputs!B2:B3 /);
    assert.match(explained, /Inputs!B1 = 0\.1/);
  });

  it("lists a formula that reads a cell through a name among its dependents", () => {
    const [listed = ""] = dependentCells(WORKBOOK(), ["Inputs!B3"]);
    assert.match(listed, /Report!A1/);
  });

  it("tells the agent the names in the reply to the tool call", async () => {
    const result = await executeSpreadsheet({}, { title: "T", sheets: WORKBOOK() });
    assert.match(result.message ?? "", /Defined names: TaxRate = Inputs!\$B\$1/);
  });
});
