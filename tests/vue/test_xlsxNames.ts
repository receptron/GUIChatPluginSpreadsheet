import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import "../../src/engine/functions/index.js";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.js";
import { calculateSheet } from "../../src/engine/index.js";
import { workbookImport } from "../../src/core/xlsxWorkbook.js";
import { toEngineSheet } from "../../src/core/engineSheets.js";
import { withAxisChange } from "../../src/core/axisEdit.js";
import { withSheetRenamed } from "../../src/core/sheetEdit.js";
import type { DefinedNameSpec } from "../../src/engine/types.js";
import { workbookForExcel } from "../../src/vue/excelDownload.js";
import { writtenNames } from "../../src/vue/xlsxNames.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";
import { sheet, type Written } from "../core/writtenSheet.js";
import { readBook } from "../core/xlsxBooks.js";

const OPTIONS = { customFunctions: NO_CUSTOM_FUNCTIONS, preferDDMMYYYY: false };

const named = (name: string, rows: Written[][], names: DefinedNameSpec[]): SpreadsheetSheet => ({ ...sheet(name, rows), names });

/** The names written for `sheets`, as `Name = Ref` with the index of a sheet's own name's sheet. */
const writtenOf = (sheets: SpreadsheetSheet[]): string[] =>
  writtenNames(sheets.map(toEngineSheet)).names.map(({ Name, Ref, Sheet }) => `${Name}${Sheet === undefined ? "" : `@${Sheet}`} = ${Ref}`);

/** `sheets` downloaded and read back as SheetJS reads a file. */
const downloaded = (sheets: SpreadsheetSheet[]): XLSX.WorkBook =>
  readBook(new Uint8Array(XLSX.write(workbookForExcel(sheets, OPTIONS), { type: "array", bookType: "xlsx" })));

const DATA: Written[][] = [[4], [8], [3]];

// A blank reads back as an empty cell, which the engine answers as "" where the stored workbook had null.
const answerText = (value: unknown): string => JSON.stringify(value ?? "");

describe("the defined names a download writes", () => {
  it("writes a reference, a constant and a formula, on the sheet that defines them and with every reference absolute", () => {
    const names = [
      { name: "Sales", refersTo: "=Sheet1!$A$1:$A$3" },
      { name: "First", refersTo: "=A1" },
      { name: "Whole", refersTo: "=B:B" },
      { name: "Rate", refersTo: "0.08" },
      { name: "Label", refersTo: 'Q1 "final"' },
      { name: "Taxed", refersTo: "=SUM(Sales)*(1+Rate)" },
    ];
    assert.deepEqual(writtenOf([named("Sheet1", DATA, names)]), [
      "Sales = Sheet1!$A$1:$A$3",
      "First = Sheet1!$A$1",
      "Whole = Sheet1!$B:$B",
      "Rate = 0.08",
      'Label = "Q1 ""final"""',
      "Taxed = SUM(Sales)*(1+Rate)",
    ]);
  });

  it("writes a sheet's own name with its sheet's index, and a workbook name without one", () => {
    const sheets = [named("Inputs", DATA, [{ name: "Rate", refersTo: "0.1" }]), named("Calc", [[1]], [{ name: "Rate", refersTo: "0.2", scope: "sheet" }])];
    assert.deepEqual(writtenOf(sheets), ["Rate = 0.1", "Rate@1 = 0.2"]);
  });

  it("writes a named LAMBDA and the names calling it, and leaves out a circular name, a refused one, and any name whose definition uses one left out", () => {
    const names = [
      { name: "Tax", refersTo: "=LAMBDA(x, x*0.1)" },
      { name: "Loop", refersTo: "=Loop+1" },
      { name: "A1", refersTo: "=1" },
      { name: "Taxed", refersTo: "=Tax(5)" },
      { name: "Chained", refersTo: "=Taxed*2" },
      { name: "Spilled", refersTo: "=Sheet1!A1#" },
      { name: "Kept", refersTo: "=2" },
      { name: "Broken", refersTo: "=#REF!" },
      { name: "UsesLoop", refersTo: "=Loop" },
    ];
    assert.deepEqual(writtenOf([named("Sheet1", DATA, names)]), [
      "Tax = _xlfn.LAMBDA(_xlpm.x,_xlpm.x*0.1)",
      "Taxed = TAX(5)",
      "Chained = Taxed*2",
      "Spilled = _xlfn.ANCHORARRAY(Sheet1!$A$1)",
      "Kept = 2",
      "Broken = #REF!",
    ]);
  });

  it("lets each sheet's formulas keep the written names they see, a sheet's own name hiding the workbook's, and call the LAMBDAs among them", () => {
    const sheets = [
      named("Inputs", DATA, [{ name: "Factor", refersTo: "0.1" }]),
      named("Calc", [[1]], [{ name: "Factor", refersTo: "=LAMBDA(x, x)", scope: "sheet" }]),
      sheet("Other", [[1]]),
    ];
    assert.deepEqual(
      writtenNames(sheets.map(toEngineSheet)).seen.map((spellings) => Array.from(spellings)),
      [
        ["FACTOR", "CALC!FACTOR"],
        ["FACTOR", "CALC!FACTOR"],
        ["FACTOR", "CALC!FACTOR"],
      ],
    );
    assert.deepEqual(
      writtenNames(sheets.map(toEngineSheet)).lambdas.map((arities) => Array.from(arities)),
      [
        [["CALC!FACTOR", 1]],
        [
          ["FACTOR", 1],
          ["CALC!FACTOR", 1],
        ],
        [["CALC!FACTOR", 1]],
      ],
    );
  });

  it("writes a definition and keeps a formula that name a sheet's own name with its sheet, from any sheet", () => {
    const sheets = [
      named("Inputs", DATA, [
        { name: "Local", refersTo: "7", scope: "sheet" },
        { name: "Alias", refersTo: "=Inputs!Local*2" },
      ]),
      sheet("Calc", [["=Inputs!Local+Alias", "=Calc!Local"]]),
    ];
    assert.deepEqual(writtenOf(sheets), ["Alias = Inputs!Local*2", "Local@0 = 7"]);
    const calc = downloaded(sheets).Sheets["Calc"];
    assert.deepEqual([calc?.["A1"]?.f, calc?.["A1"]?.v], ["Inputs!Local+Alias", 21]);
    assert.equal(calc?.["B1"]?.f, undefined);
  });

  it("writes a name's comment, which Name Manager shows", () => {
    const sheets = [
      named("Sheet1", DATA, [
        { name: "Rate", refersTo: "0.1", comment: "VAT, 2025" },
        { name: "Plain", refersTo: "1" },
      ]),
    ];
    assert.deepEqual(
      downloaded(sheets).Workbook?.Names?.map(({ Name, Comment }) => [Name, Comment]),
      [
        ["Rate", "VAT, 2025"],
        ["Plain", undefined],
      ],
    );
  });

  it("writes a definition holding a 3-D reference with its sheet range kept", () => {
    const sheets = [named("Jan", [[1, 10]], [{ name: "Quarter", refersTo: "=SUM(Jan:Mar!A1)+B1" }]), sheet("Feb", [[2]]), sheet("Mar", [[3]])];
    assert.deepEqual(writtenOf(sheets), ["Quarter = SUM(Jan:Mar!$A$1)+Jan!$B$1"]);
  });

  it("leaves out a definition holding a 3-D reference no function reads, and writes one a function reads, through IF too", () => {
    const spans: DefinedNameSpec[] = [
      { name: "Bare", refersTo: "=Jan:Mar!A1" },
      { name: "BareRange", refersTo: "=Jan:Mar!A1:A2" },
      { name: "Added", refersTo: "=Jan:Mar!A1+1" },
      { name: "Looked", refersTo: "=INDEX(Jan:Mar!A1:A2,1)" },
      { name: "Summed", refersTo: "=SUM(Jan:Mar!A1:A2)" },
      { name: "Largest", refersTo: "=max(Jan:Mar!A1)" },
      { name: "Chosen", refersTo: "=SUM(IF(TRUE,Jan:Mar!A1,0))" },
    ];
    const sheets = [named("Jan", [[1]], spans), sheet("Feb", [[2]]), sheet("Mar", [[3]])];
    assert.deepEqual(writtenOf(sheets), ["Summed = SUM(Jan:Mar!$A$1:$A$2)", "Largest = MAX(Jan:Mar!$A$1)", "Chosen = SUM(IF(TRUE,Jan:Mar!$A$1,0))"]);
  });

  it("leaves out a name reading a table, and writes a formula using it as its answer", () => {
    const tabled: SpreadsheetSheet = {
      ...named("S", [["Amount", "=Total", "=SUM(Sales[Amount])"], [2], [4]], [{ name: "Total", refersTo: "=SUM(Sales[Amount])" }]),
      tables: [{ name: "Sales", range: "A1:A3" }],
    };
    assert.deepEqual(writtenOf([tabled]), []);
    const written = downloaded([tabled]).Sheets["S"];
    assert.deepEqual([written?.["B1"]?.f, written?.["B1"]?.v], [undefined, 6]);
    assert.deepEqual([written?.["C1"]?.f, written?.["C1"]?.v], ["SUM(A2:A3)", 6]);
  });

  it("writes none for a workbook without names", () => {
    assert.deepEqual(writtenNames([sheet("Sheet1", DATA)].map(toEngineSheet)), { names: [], seen: [new Set()], lambdas: [new Map()] });
    assert.deepEqual(downloaded([sheet("Sheet1", DATA)]).Workbook?.Names ?? [], []);
  });

  it("writes the names of a workbook whose sheet is protected, beside the sheet's protection", () => {
    const sheets = [{ ...named("Inputs", DATA, [{ name: "Sales", refersTo: "=A1:A3" }]), protection: true }, sheet("Report", [["=SUM(Sales)"]])];
    const workbook = workbookForExcel(sheets, OPTIONS);
    assert.deepEqual(workbook.Workbook?.Names, [{ Name: "Sales", Ref: "Inputs!$A$1:$A$3" }]);
    assert.ok(workbook.Sheets["Inputs"]?.["!protect"] !== undefined);
    assert.equal(workbook.Sheets["Report"]?.["A1"]?.f, "SUM(Sales)");
  });
});

const answers = (sheets: SpreadsheetSheet[]): unknown[][][] => {
  const engineSheets = sheets.map(toEngineSheet);
  return engineSheets.map((engineSheet) => calculateSheet(engineSheet, engineSheets, { skipFormatting: true }).data.map((row) => row.map(answerText)));
};

const namedBook = (): SpreadsheetSheet[] => [
  named(
    "Sheet1",
    [...DATA, ["=SUM(Sales)*Rate", "=Tax(A1)", "=sales*2"]],
    [
      { name: "Sales", refersTo: "=Sheet1!$A$1:$A$3" },
      { name: "Rate", refersTo: "0.5" },
      { name: "Tax", refersTo: "=LAMBDA(x, x*Rate)" },
    ],
  ),
  named("Sheet2", [["=Rate*10", "=Sales"]], [{ name: "Rate", refersTo: "3", scope: "sheet" }]),
];

describe("a download of a workbook with defined names", () => {
  it("names them in the file, and keeps the formulas that use them with their answers", () => {
    const read = downloaded(namedBook());
    assert.deepEqual(
      read.Workbook?.Names?.map(({ Name, Ref, Sheet }) => ({ Name, Ref, Sheet })),
      [
        { Name: "Sales", Ref: "Sheet1!$A$1:$A$3", Sheet: undefined },
        { Name: "Rate", Ref: "0.5", Sheet: undefined },
        { Name: "Tax", Ref: "_xlfn.LAMBDA(_xlpm.x,_xlpm.x*Rate)", Sheet: undefined },
        { Name: "Rate", Ref: "3", Sheet: 1 },
      ],
    );
    const first = read.Sheets["Sheet1"];
    assert.deepEqual([first?.["A4"]?.f, first?.["A4"]?.v], ["SUM(Sales)*Rate", 7.5]);
    assert.deepEqual([first?.["B4"]?.f, first?.["B4"]?.v], ["TAX(A1)", 2]);
    assert.deepEqual([first?.["C4"]?.f, first?.["C4"]?.v], ["sales*2", 8]);
    assert.deepEqual([read.Sheets["Sheet2"]?.["A1"]?.f, read.Sheets["Sheet2"]?.["A1"]?.v], ["Rate*10", 30]);
  });

  it("opens again with its names, and calculates to the answers the workbook had", () => {
    const { sheets: reread, report } = workbookImport(downloaded(namedBook()));
    assert.deepEqual(report.definedNames, []);
    assert.deepEqual(
      reread.map(({ names }) => names),
      [
        [
          { name: "Sales", refersTo: "=Sheet1!$A$1:$A$3" },
          { name: "Rate", refersTo: "=0.5" },
          { name: "Tax", refersTo: "=LAMBDA(x,x*Rate)" },
        ],
        [{ name: "Rate", refersTo: "=3", scope: "sheet" }],
      ],
    );
    assert.deepEqual(answers(reread), answers(namedBook()));
  });
});

const edited = (result: SpreadsheetSheet[] | string): SpreadsheetSheet[] => (typeof result === "string" ? assert.fail(result) : result);

const editedNamesBook = (): SpreadsheetSheet[] => [named("Data", DATA, [{ name: "Sales", refersTo: "=Data!$A$1:$A$3" }]), sheet("Calc", [["=SUM(Sales)"]])];

describe("the names a download writes after the workbook's rows and sheets are edited", () => {
  it("writes a name's definition moved with a row inserted above its cells", () => {
    const moved = edited(withAxisChange(editedNamesBook(), { sheet: "Data", axis: "row", kind: "insert", at: 1, count: 1 }));
    assert.deepEqual(writtenOf(moved), ["Sales = Data!$A$2:$A$4"]);
  });

  it("writes a name's range grown by rows inserted inside it, and shrunk by rows deleted from it", () => {
    const grown = edited(withAxisChange(editedNamesBook(), { sheet: "Data", axis: "row", kind: "insert", at: 2, count: 2 }));
    assert.deepEqual(writtenOf(grown), ["Sales = Data!$A$1:$A$5"]);
    const shrunk = edited(withAxisChange(editedNamesBook(), { sheet: "Data", axis: "row", kind: "delete", at: 2, count: 1 }));
    assert.deepEqual(writtenOf(shrunk), ["Sales = Data!$A$1:$A$2"]);
    assert.equal(downloaded(shrunk).Sheets["Calc"]?.["A1"]?.f, "SUM(Sales)");
  });

  it("leaves out a name whose rows are all deleted (Data!#REF!), writing the formula using it as its #REF! answer", () => {
    const gone = edited(withAxisChange(editedNamesBook(), { sheet: "Data", axis: "row", kind: "delete", at: 1, count: 3 }));
    assert.deepEqual(gone[0]?.names, [{ name: "Sales", refersTo: "=Data!#REF!" }]);
    assert.deepEqual(writtenOf(gone), []);
    const calc = downloaded(gone).Sheets["Calc"]?.["A1"];
    assert.equal(calc?.f, undefined);
    assert.equal(calc?.w, "#REF!");
  });

  it("writes a name's definition on its sheet's new name after a rename", () => {
    const renamed = edited(withSheetRenamed(editedNamesBook(), 0, "Figures"));
    assert.deepEqual(writtenOf(renamed), ["Sales = Figures!$A$1:$A$3"]);
    assert.equal(downloaded(renamed).Sheets["Calc"]?.["A1"]?.f, "SUM(Sales)");
  });
});
