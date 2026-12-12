// Named LAMBDAs in the Excel download (#1309): written as Excel stores them, `_xlfn.LAMBDA` with each parameter under
// `_xlpm.`, the formulas calling them kept; anything Excel would read differently left out, its callers written as answers.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import "../../src/engine/functions/index.js";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.js";
import { calculateSheet } from "../../src/engine/index.js";
import { toEngineSheet } from "../../src/core/engineSheets.js";
import { withAxisChange } from "../../src/core/axisEdit.js";
import { importedFormula } from "../../src/core/xlsxFormulaImport.js";
import type { DefinedNameSpec } from "../../src/engine/types.js";
import { workbookForExcel } from "../../src/vue/excelDownload.js";
import { writtenNames } from "../../src/vue/xlsxNames.js";
import { withoutTableNames } from "../../src/vue/xlsxTableNames.js";
import { excelStoredFormulaWithTables } from "../../src/vue/xlsxTableFormulas.js";
import { tableSetOf } from "../../src/engine/tables.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";
import { isRecord } from "../../src/engine/guards.js";
import { sheet, type Written } from "../core/writtenSheet.js";
import { readBook } from "../core/xlsxBooks.js";

const OPTIONS = { customFunctions: NO_CUSTOM_FUNCTIONS, preferDDMMYYYY: false };
const NO_NAMES: ReadonlySet<string> = new Set();

const named = (name: string, rows: Written[][], names: DefinedNameSpec[]): SpreadsheetSheet => ({ ...sheet(name, rows), names });

const writtenOf = (sheets: SpreadsheetSheet[]): string[] =>
  writtenNames(sheets.map(toEngineSheet)).names.map(({ Name, Ref, Sheet }) => `${Name}${Sheet === undefined ? "" : `@${Sheet}`} = ${Ref}`);

const downloaded = (sheets: SpreadsheetSheet[]): XLSX.WorkBook =>
  readBook(new Uint8Array(XLSX.write(workbookForExcel(sheets, OPTIONS), { type: "array", bookType: "xlsx" })));

/** A cell's formula and value as the file holds them. */
const cellOf = (book: XLSX.WorkBook, sheetName: string, address: string): [string | undefined, unknown] => {
  const cell = book.Sheets[sheetName]?.[address];
  return [cell?.f, cell?.v];
};

const DATA: Written[][] = [[4], [8], [3]];

const edited = (result: SpreadsheetSheet[] | string): SpreadsheetSheet[] => (typeof result === "string" ? assert.fail(result) : result);

const totalBook = (): SpreadsheetSheet[] => [
  named("Data", DATA, [{ name: "Total", refersTo: "=LAMBDA(k, SUM(Data!A1:A3)*k)" }]),
  sheet("Calc", [["=Total(2)"]]),
];

describe("named LAMBDAs in a download", () => {
  it("writes each with its parameters under _xlpm., and keeps the formulas calling it", () => {
    const names = [
      { name: "Hyp", refersTo: "=LAMBDA(a, b, SQRT(a^2+b^2))" },
      { name: "Double", refersTo: "=LAMBDA(x, x*2)" },
      { name: "Quad", refersTo: "=LAMBDA(x, Double(Double(x)))" },
      { name: "Nullary", refersTo: "=LAMBDA(42)" },
    ];
    const sheets = [named("S", [[3, "=Hyp(3,4)", "=double(A1)", "=Quad(A1)+Nullary()"]], names)];
    assert.deepEqual(writtenOf(sheets), [
      "Hyp = _xlfn.LAMBDA(_xlpm.a,_xlpm.b,SQRT(_xlpm.a^2+_xlpm.b^2))",
      "Double = _xlfn.LAMBDA(_xlpm.x,_xlpm.x*2)",
      "Quad = _xlfn.LAMBDA(_xlpm.x,DOUBLE(DOUBLE(_xlpm.x)))",
      "Nullary = _xlfn.LAMBDA(42)",
    ]);
    const book = downloaded(sheets);
    assert.deepEqual(
      [cellOf(book, "S", "B1"), cellOf(book, "S", "C1"), cellOf(book, "S", "D1")],
      [
        ["HYP(3,4)", 5],
        ["DOUBLE(A1)", 6],
        ["QUAD(A1)+NULLARY()", 54],
      ],
    );
  });

  it("reads a parameter over a name of the same spelling, and makes the body's references absolute on their sheet", () => {
    const names = [
      { name: "Rate", refersTo: "0.5" },
      { name: "Twice", refersTo: "=LAMBDA(rate, rate*2)" },
      { name: "AddUp", refersTo: "=LAMBDA(rows, rcount, rows+rcount)" },
      { name: "LongestParameter", refersTo: `=LAMBDA(${"b".repeat(255)}, 1)` },
      { name: "Scaled", refersTo: "=LAMBDA(x, x*Rate+A1)" },
    ];
    assert.deepEqual(writtenOf([named("S", DATA, names)]), [
      "Rate = 0.5",
      "Twice = _xlfn.LAMBDA(_xlpm.rate,_xlpm.rate*2)",
      "AddUp = _xlfn.LAMBDA(_xlpm.rows,_xlpm.rcount,_xlpm.rows+_xlpm.rcount)",
      `LongestParameter = _xlfn.LAMBDA(_xlpm.${"b".repeat(255)},1)`,
      "Scaled = _xlfn.LAMBDA(_xlpm.x,_xlpm.x*Rate+S!$A$1)",
    ]);
  });

  it("leaves out a LAMBDA Excel would read differently, writing the formulas calling it as their answers, and writes a recursive one", () => {
    const names = [
      { name: "Optional", refersTo: "=LAMBDA(x, [y], x)" },
      { name: "WithLet", refersTo: "=LAMBDA(x, LET(y, x, y))" },
      { name: "Nested", refersTo: "=LAMBDA(x, LAMBDA(y, y)(x))" },
      { name: "RowLetter", refersTo: "=LAMBDA(r, r+1)" },
      { name: "RowColumn", refersTo: "=LAMBDA(R1C, R1C+1)" },
      { name: "Column2", refersTo: "=LAMBDA(c2, c2+1)" },
      { name: "Dotted", refersTo: "=LAMBDA(foo.bar, foo.bar+1)" },
      { name: "LongParameter", refersTo: `=LAMBDA(${"a".repeat(256)}, 1)` },
      { name: "Twice", refersTo: "=LAMBDA(x, x, 1)" },
      { name: "CallsParameter", refersTo: "=LAMBDA(f, f(1))" },
      { name: "Recursive", refersTo: "=LAMBDA(n, IF(n<1, 0, Recursive(n-1)))" },
      { name: "Double", refersTo: "=LAMBDA(x, x*2)" },
      { name: "Alias", refersTo: "=Double" },
    ];
    const sheets = [named("S", [[1, "=Optional(1)", "=WithLet(2)", "=Double", "=Double(2)"]], names)];
    assert.deepEqual(writtenOf(sheets), ["Recursive = _xlfn.LAMBDA(_xlpm.n,IF(_xlpm.n<1,0,RECURSIVE(_xlpm.n-1)))", "Double = _xlfn.LAMBDA(_xlpm.x,_xlpm.x*2)"]);
    const book = downloaded(sheets);
    assert.deepEqual(
      [cellOf(book, "S", "B1"), cellOf(book, "S", "C1"), cellOf(book, "S", "E1")],
      [
        [undefined, 1],
        [undefined, 2],
        ["DOUBLE(2)", 4],
      ],
    );
    assert.equal(cellOf(book, "S", "D1")[0], undefined);
  });

  it("keeps a call of a sheet's own LAMBDA on its sheet, or named with its sheet from any sheet", () => {
    const sheets = [
      named("Calc", [["=Half(8)"]], [{ name: "Half", refersTo: "=LAMBDA(x, x/2)", scope: "sheet" }]),
      named("Other", [["=Half(8)", "=Calc!Half(8)", "=Calc!Half", "=Calc!Half(8)+Quarter(4)"]], [{ name: "Quarter", refersTo: "=LAMBDA(x, Calc!Half(x)/2)" }]),
    ];
    assert.deepEqual(writtenOf(sheets), ["Quarter = _xlfn.LAMBDA(_xlpm.x,Calc!Half(_xlpm.x)/2)", "Half@0 = _xlfn.LAMBDA(_xlpm.x,_xlpm.x/2)"]);
    const book = downloaded(sheets);
    assert.deepEqual(
      [cellOf(book, "Calc", "A1"), cellOf(book, "Other", "B1"), cellOf(book, "Other", "D1")],
      [
        ["HALF(8)", 4],
        ["Calc!Half(8)", 4],
        ["Calc!Half(8)+QUARTER(4)", 5],
      ],
    );
    assert.deepEqual([cellOf(book, "Other", "A1")[0], cellOf(book, "Other", "C1")[0]], [undefined, undefined]);
  });

  it("writes as its answer a call of a LAMBDA with another number of arguments than it has parameters, or one left empty", () => {
    const names = [
      { name: "Double", refersTo: "=LAMBDA(x, x*2)" },
      { name: "Nullary", refersTo: "=LAMBDA(42)" },
      { name: "Hyp", refersTo: "=LAMBDA(a, b, SQRT(a^2+b^2))" },
      { name: "Half", refersTo: "=LAMBDA(x, x/2)", scope: "sheet" as const },
      { name: "Lenient", refersTo: "=LAMBDA(x, Double())" },
    ];
    const calls = ["=Double()", "=Double(1,2)", "=Hyp(,4)", "=Nullary(1)", "=Calc!Half()", "=Calc!Half(1,2)", "=Double(3)", "=Calc!Half(3)"];
    const sheets = [named("Calc", [calls], names)];
    assert.deepEqual(
      writtenOf(sheets).map((written) => written.split(" =")[0]),
      ["Double", "Nullary", "Hyp", "Half@0"],
    );
    const book = downloaded(sheets);
    const formulas = ["A1", "B1", "C1", "D1", "E1", "F1", "G1", "H1"].map((address) => cellOf(book, "Calc", address)[0]);
    assert.deepEqual(formulas, [undefined, undefined, undefined, undefined, undefined, undefined, "DOUBLE(3)", "Calc!Half(3)"]);
  });

  it("moves a LAMBDA's references with rows inserted into and deleted from its range", () => {
    const grown = edited(withAxisChange(totalBook(), { sheet: "Data", axis: "row", kind: "insert", at: 2, count: 1 }));
    assert.deepEqual(writtenOf(grown), ["Total = _xlfn.LAMBDA(_xlpm.k,SUM(Data!$A$1:$A$4)*_xlpm.k)"]);
    const shrunk = edited(withAxisChange(totalBook(), { sheet: "Data", axis: "row", kind: "delete", at: 1, count: 1 }));
    assert.deepEqual(writtenOf(shrunk), ["Total = _xlfn.LAMBDA(_xlpm.k,SUM(Data!$A$1:$A$2)*_xlpm.k)"]);
    assert.deepEqual(cellOf(downloaded(shrunk), "Calc", "A1"), ["TOTAL(2)", 22]);
  });
});

const imported = (stored: string): string => {
  const read = importedFormula(stored, NO_NAMES);
  return "formula" in read ? read.formula : assert.fail(`${stored}: ${read.blocker}`);
};

/** `book`'s sheets as this workbook reads them back: each formula and each name's definition through the import's reading. */
function readBack(book: XLSX.WorkBook): SpreadsheetSheet[] {
  const namesOn = (index: number): DefinedNameSpec[] =>
    (book.Workbook?.Names ?? [])
      .filter(({ Sheet }) => Sheet === undefined || Sheet === index)
      .map(({ Name, Ref, Sheet }): DefinedNameSpec => {
        const name = { name: Name, refersTo: imported(Ref) };
        return Sheet === undefined ? name : Object.assign(name, { scope: "sheet" as const });
      });
  return book.SheetNames.map((name, index) => {
    const cells = book.Sheets[name] ?? {};
    const range = XLSX.utils.decode_range(cells["!ref"] ?? "A1");
    const data = Array.from({ length: range.e.r + 1 }, (_, row) =>
      Array.from({ length: range.e.c + 1 }, (__, col) => {
        const cell = cells[XLSX.utils.encode_cell({ r: row, c: col })];
        return { v: cell?.f === undefined ? (cell?.v ?? null) : imported(cell.f) };
      }),
    );
    return { name, data, names: namesOn(index) };
  });
}

const BLANK_ANSWER = JSON.stringify("");

const answeredRow = (values: readonly unknown[]): string[] => {
  const texts = values.map((value) => JSON.stringify(value ?? ""));
  return texts.slice(0, texts.findLastIndex((text) => text !== BLANK_ANSWER) + 1);
};

/** Each sheet's answers, row by row, without the blanks a read-back range pads a row with. */
const answers = (sheets: SpreadsheetSheet[]): string[][][] => {
  const engineSheets = sheets.map(toEngineSheet);
  return engineSheets.map((engineSheet) => calculateSheet(engineSheet, engineSheets, { skipFormatting: true }).data.map(answeredRow));
};

describe("a download with named LAMBDAs read back through SheetJS and the import", () => {
  it("calculates to the answers the workbook had, its LAMBDAs and their calls read back as formulas", () => {
    const sheets = [
      named(
        "Data",
        [...DATA, ["=Hyp(A1,A3)", "=SUM(MAP(A1:A3, Double))", "=Total(2)", "=Calc!Half(10)"]],
        [
          { name: "Hyp", refersTo: "=LAMBDA(a, b, SQRT(a^2+b^2))" },
          { name: "Double", refersTo: "=LAMBDA(x, x*2)" },
          { name: "Total", refersTo: "=LAMBDA(k, SUM(Data!A1:A3)*k+Double(k))" },
        ],
      ),
      named("Calc", [["=Half(Total(1))", "=Double(Hyp(3,4))"]], [{ name: "Half", refersTo: "=LAMBDA(x, x/2)", scope: "sheet" }]),
    ];
    const book = downloaded(sheets);
    const reread = readBack(book);
    assert.deepEqual(
      reread[1]?.names?.map(({ name, refersTo }) => `${name} = ${refersTo}`),
      ["Hyp = =LAMBDA(a,b,SQRT(a^2+b^2))", "Double = =LAMBDA(x,x*2)", "Total = =LAMBDA(k,SUM(Data!$A$1:$A$3)*k+DOUBLE(k))", "Half = =LAMBDA(x,x/2)"],
    );
    assert.deepEqual(
      reread[1]?.data[0]?.map((cell) => (isRecord(cell) ? cell["v"] : cell)),
      ["=HALF(TOTAL(1))", "=DOUBLE(HYP(3,4))"],
    );
    assert.deepEqual(answers(reread), answers(sheets));
  });
});

describe("named LAMBDAs beside the tables a download writes", () => {
  it("keeps a call of a LAMBDA in a formula kept with its structured references", () => {
    const tables = tableSetOf([{ name: "Data", tables: [{ name: "Sales", range: "A1:A3" }], data: [[{ v: "Amount" }]] }]).tables;
    const cell = { sheet: "Data", row: 5, col: 0 };
    const stored = (lambdaArities: ReadonlyMap<string, number>): string | null =>
      excelStoredFormulaWithTables("Double(SUM(Sales[Amount]))", tables, new Set(["SALES"]), cell, { definedNames: new Set(["DOUBLE"]), lambdaArities });
    assert.equal(stored(new Map([["DOUBLE", 1]])), "DOUBLE(SUM(Sales[Amount]))");
    assert.equal(stored(new Map([["DOUBLE", 2]])), null);
    assert.equal(stored(new Map()), null);
  });

  it("leaves a LAMBDA spelled like a written table out of the names and out of what formulas may call", () => {
    const written = writtenNames(
      [
        named("S", DATA, [
          { name: "Sales", refersTo: "=LAMBDA(x, x)" },
          { name: "Double", refersTo: "=LAMBDA(x, x*2)" },
        ]),
      ].map(toEngineSheet),
    );
    const kept = withoutTableNames(written, new Set(["SALES"]));
    assert.deepEqual([kept.names.map(({ Name }) => Name), kept.lambdas.map((arities) => Array.from(arities))], [["Double"], [[["DOUBLE", 1]]]]);
  });
});
