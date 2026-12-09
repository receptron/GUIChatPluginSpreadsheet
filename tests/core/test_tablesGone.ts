// A deleted sheet's tables and formulas' references to them written as #REF!, as Excel writes them (#1217). The generated
// check holds the rewrite to the reading the engine resolves: what it rewrites is exactly what resolving rewrites, and
// nothing it leaves reads a gone table. Rerun with TABLES_GONE_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { tablesGoneWith, tablesOnSheet } from "../../src/core/tablesGone.ts";
import { withStructuredReferences } from "../../src/engine/structuredReferences.ts";
import type { TabledSheet } from "../../src/engine/tables.ts";
import { pick, seededRandom } from "../engine/seededRandom.ts";

const DATA: TabledSheet = {
  name: "Data",
  data: [
    ["Region", "Amount", "Q#1"],
    ["East", 10, 1],
    ["West", 20, 2],
  ],
  tables: [{ name: "Sales", range: "A1:C3" }],
};
const OTHER: TabledSheet = {
  name: "Other",
  data: [
    ["A", "B"],
    [1, 2],
  ],
  tables: [{ name: "AB", range: "A1:B2" }],
};
const BOOK: readonly TabledSheet[] = [DATA, OTHER, { name: "Report", data: [] }];
const goneFromData = tablesGoneWith(BOOK, "Data");

describe("tablesOnSheet", () => {
  it("finds the usable tables standing on the sheet, by upper-case name", () => {
    assert.deepEqual(Array.from(tablesOnSheet(BOOK, "Data").keys()), ["SALES"]);
    assert.deepEqual(Array.from(tablesOnSheet(BOOK, "Other").keys()), ["AB"]);
  });

  it("finds none on a sheet without tables, a sheet the workbook does not have, or a name spelled in another case", () => {
    assert.equal(tablesOnSheet(BOOK, "Report").size, 0);
    assert.equal(tablesOnSheet(BOOK, "Nowhere").size, 0);
    assert.equal(tablesOnSheet(BOOK, "DATA").size, 0);
    assert.equal(tablesOnSheet([], "Data").size, 0);
  });

  it("leaves out a table the workbook cannot use, which is not what its name reads", () => {
    const badRange: TabledSheet = { ...DATA, tables: [{ name: "Sales", range: "Other!A1:C3" }] };
    assert.equal(tablesOnSheet([badRange], "Data").size, 0);
    const notTables: TabledSheet = { ...DATA, tables: "Sales" };
    assert.equal(tablesOnSheet([notTables], "Data").size, 0);
    const taken: TabledSheet = { ...OTHER, tables: [{ name: "Sales", range: "A1:B2" }] };
    assert.equal(tablesOnSheet([taken, DATA], "Data").size, 0);
    assert.deepEqual(Array.from(tablesOnSheet([DATA, taken], "Data").keys()), ["SALES"]);
  });
});

describe("tablesGoneWith", () => {
  it("writes each reference naming a gone table as #REF!, whatever its specifier", () => {
    const cases: [string, string][] = [
      ["=SUM(Sales[Amount])", "=SUM(#REF!)"],
      ["=ROWS(Sales)", "=ROWS(#REF!)"],
      ["=Sales[@Amount]*2", "=#REF!*2"],
      ["=Sales[[#Headers],[Region]]", "=#REF!"],
      ["=SUM(Sales[[Region]:[Amount]])", "=SUM(#REF!)"],
      ["=Sales[Q'#1]", "=#REF!"],
      ["=Sales[#Totals]", "=#REF!"],
      ["=sales[amount]+SALES[#All]", "=#REF!+#REF!"],
      ["=Sales[Nope]", "=#REF!"],
      ["=Sales[Bad", "=#REF!"],
      ["=SUM(Sales[Amount],AB[A])", "=SUM(#REF!,AB[A])"],
    ];
    cases.forEach(([formula, written]) => assert.equal(goneFromData(formula), written, formula));
  });

  it("keeps text that does not read a gone table", () => {
    const kept = [
      "",
      "=1+2",
      '="Sales[Amount]"',
      "=LET(Sales,1,Sales+1)",
      "=Sales(1)",
      "=[@Amount]",
      "=SalesX[Amount]",
      "=x.Sales",
      "=AB[A]+AB",
      "=Data!A1",
      "=[Book.xlsx]Data!A1",
    ];
    kept.forEach((formula) => assert.equal(goneFromData(formula), formula, formula));
  });

  it("rewrites nothing when the deleted sheet holds no table", () => {
    const none = tablesGoneWith(BOOK, "Report");
    ["=SUM(Sales[Amount])", "=ROWS(Sales)", "=AB[A]"].forEach((formula) => assert.equal(none(formula), formula));
  });

  it("keeps a column spelled like a gone table where Excel reads the column", () => {
    const gone = tablesGoneWith(BOOK, "Other");
    assert.equal(gone("=AB$1+$AB1+SUM(A:AB)"), "=AB$1+$AB1+SUM(A:AB)");
    assert.equal(gone("=AB+AB[B]"), "=#REF!+#REF!");
  });
});

const TOKENS = [
  "Sales",
  "sales",
  "AB",
  "Nope",
  "[Amount]",
  "[@Amount]",
  "[@]",
  "[#Totals]",
  "[[#Headers],[Region]]",
  "[[Region]:[Amount]]",
  "[Q'#1]",
  "[Bad",
  "]",
  "[",
  "(",
  ")",
  ",",
  ":",
  "$",
  "!",
  "Data!",
  '"Sales[Amount]"',
  "LET(",
  "LAMBDA(",
  "SUM(",
  " ",
  "A1",
  "AB$1",
  "1",
  "@",
  "#",
  "[Book.xlsx]",
  "x",
  ".",
];
const ROUNDS = 3000;
const MAX_TOKENS = 8;
const seed = Number(process.env["TABLES_GONE_SEED"] ?? Date.now() % 1_000_000);

describe(`tablesGoneWith over generated formulas (seed ${seed})`, () => {
  const tables = tablesOnSheet(BOOK, "Data");
  // A cell on a sheet without tables, so a reference without a table name reads none.
  const report = { sheet: "Report", row: 0, col: 0 };

  it("rewrites what resolving the table rewrites, and leaves nothing that still reads it", () => {
    const random = seededRandom(seed);
    Array.from({ length: ROUNDS }).forEach(() => {
      const formula = `=${Array.from({ length: 1 + Math.floor(random() * MAX_TOKENS) }, () => pick(random, TOKENS)).join("")}`;
      const gone = goneFromData(formula);
      assert.equal(gone === formula, withStructuredReferences(formula, tables, report) === formula, formula);
      assert.equal(withStructuredReferences(gone, tables, report), gone, formula);
      assert.equal(goneFromData(gone), gone, formula);
    });
  });
});
