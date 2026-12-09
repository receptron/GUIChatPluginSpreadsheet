// The workbook's iterative-calculation setting kept where the workbook goes: to the engine, in the reply,
// through a save, and through an .xlsx download and import as Excel's `calcPr`.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import { toEngineSheet } from "../../src/core/engineSheets.js";
import { calculationErrors, calculationErrorsNote } from "../../src/core/calculationErrors.js";
import { executeSpreadsheetDispatch } from "../../src/core/dispatch.js";
import { calcPrIteration } from "../../src/core/xlsxIteration.js";
import { applyWorkbookEdits } from "../../src/core/workbookEdits.js";
import { sheetsFromCsv } from "../../src/core/csvImport.js";
import type { CsvSheet } from "../../src/core/types.js";
import { workbookImport } from "../../src/core/xlsxWorkbook.js";
import { xlsxBytes as downloadedBytes } from "../../src/vue/excelDownload.js";
import { withIterationCalcPr } from "../../src/vue/xlsxCalcPr.js";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.js";
import { isRecord } from "../../src/engine/guards.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";
import { bytesFiles, readBook, xlsxBytes } from "./xlsxBooks.js";

const sheet = (rows: (string | number)[][], iterativeCalculation?: unknown, name = "S"): SpreadsheetSheet => ({
  name,
  data: rows.map((row) => row.map((v) => ({ v }))),
  ...(iterativeCalculation === undefined ? {} : { iterativeCalculation }),
});

const SETTING = { enabled: true, maxIterations: 7, maxChange: 0.25 };

describe("toEngineSheet", () => {
  it("carries the setting to the engine, and adds nothing without one", () => {
    assert.deepEqual(toEngineSheet(sheet([[1]], SETTING)).iterativeCalculation, SETTING);
    assert.equal("iterativeCalculation" in toEngineSheet(sheet([[1]])), false);
  });
});

describe("the reply", () => {
  it("says the loops did not converge within the maximum, in place of #REF!", () => {
    const errors = calculationErrors([sheet([["=A1+1"]], SETTING)]);
    assert.equal(errors.loopCount, 0);
    assert.deepEqual(errors.iteration, { converged: false, iterations: 7 });
    assert.match(calculationErrorsNote(errors), /did not converge within the maximum of 7 iteration\(s\)/);
  });

  it("says in how many iterations they converged", () => {
    const errors = calculationErrors([sheet([[1000, "=0.1*(A1+C1)/2", "=A1+B1"]], { enabled: true })]);
    assert.equal(errors.iteration?.converged, true);
    assert.match(calculationErrorsNote(errors), new RegExp(`converged in ${errors.iteration?.iterations} iteration\\(s\\)`));
  });

  it("names the circular reference as before when the setting is off", () => {
    const errors = calculationErrors([sheet([["=A1+1"]], { enabled: false })]);
    assert.equal(errors.loopCount, 1);
    assert.equal(errors.iteration, undefined);
    assert.match(calculationErrorsNote(errors), /show #REF!/);
  });
});

describe("a save", () => {
  it("keeps the setting", async () => {
    const files = bytesFiles();
    const path = "artifacts/spreadsheets/iterative.json";
    const sheets = [sheet([["=A1+1"]], SETTING), sheet([[2]], undefined, "T")];
    await executeSpreadsheetDispatch(files, { kind: "saveSpreadsheet", path, sheets });
    const loaded = await executeSpreadsheetDispatch(files, { kind: "loadSpreadsheet", path });
    assert.deepEqual(loaded.data?.sheets, sheets);
  });
});

describe("an edit in place", () => {
  it("keeps the setting on the sheet it edits", () => {
    const outcome = applyWorkbookEdits([sheet([["=A1+1", 1]], SETTING)], [{ op: "set", cell: "S!B1", write: { v: 2 } }]);
    assert.ok(outcome.ok);
    assert.deepEqual(outcome.sheets[0]?.iterativeCalculation, SETTING);
  });
});

describe("a sheet loaded from CSV", () => {
  it("keeps the setting given beside its csv", async () => {
    const given: CsvSheet = { name: "S", csv: { text: "1,=A1+1\n" }, iterativeCalculation: SETTING };
    const { sheets } = await sheetsFromCsv([given], null);
    const [loaded] = sheets;
    assert.ok(loaded !== null && typeof loaded === "object" && "iterativeCalculation" in loaded);
    assert.deepEqual(loaded.iterativeCalculation, SETTING);
  });
});

describe("calcPrIteration", () => {
  it("reads calcPr's iterate, count and change as SheetJS gives them", () => {
    assert.deepEqual(calcPrIteration({ iterate: "1", iterateCount: "50", iterateDelta: "0.0001" }), { enabled: true, maxIterations: 50, maxChange: 0.0001 });
    assert.deepEqual(calcPrIteration({ iterate: "true" }), { enabled: true });
    assert.deepEqual(calcPrIteration({ iterate: true, iterateCount: "x" }), { enabled: true });
  });

  it("is null when the workbook does not iterate", () => {
    [undefined, null, {}, { iterate: "0" }, { iterate: "false" }, { iterate: false, iterateCount: "5" }].forEach((calcPr) =>
      assert.equal(calcPrIteration(calcPr), null, JSON.stringify(calcPr)),
    );
  });
});

describe("withIterationCalcPr", () => {
  const settings = { maxIterations: 7, maxChange: 0.25 };
  const element = '<calcPr iterate="1" iterateCount="7" iterateDelta="0.25"/>';

  it("puts calcPr after definedNames and before what follows it", () => {
    assert.equal(withIterationCalcPr("<workbook><sheets/></workbook>", settings), `<workbook><sheets/>${element}</workbook>`);
    assert.equal(
      withIterationCalcPr("<workbook><sheets/><definedNames/><extLst/></workbook>", settings),
      `<workbook><sheets/><definedNames/>${element}<extLst/></workbook>`,
    );
  });

  it("sets the iteration attributes of a calcPr the part had, keeping its others", () => {
    const iteration = 'iterate="1" iterateCount="7" iterateDelta="0.25"';
    assert.equal(withIterationCalcPr('<workbook><calcPr calcId="1"/></workbook>', settings), `<workbook><calcPr calcId="1" ${iteration}/></workbook>`);
    assert.equal(
      withIterationCalcPr('<workbook><calcPr calcId="999" calcMode="manual"></calcPr></workbook>', settings),
      `<workbook><calcPr calcId="999" calcMode="manual" ${iteration}/></workbook>`,
    );
    assert.equal(
      withIterationCalcPr(`<workbook><calcPr iterate="0" calcId="2" iterateCount='5' iterateDelta="1" /></workbook>`, settings),
      `<workbook><calcPr calcId="2" ${iteration}/></workbook>`,
    );
  });
});

/** `sheets` downloaded as Excel would get them, and opened again. */
const downloadedAndOpened = (sheets: SpreadsheetSheet[]) => {
  const bytes = downloadedBytes(sheets, { customFunctions: NO_CUSTOM_FUNCTIONS, preferDDMMYYYY: false });
  const book = XLSX.read(bytes, { type: "array", cellFormula: true, cellNF: true, xlfn: true });
  return { book, opened: workbookImport(book).sheets };
};

// SheetJS reads calcPr into Workbook.CalcPr, which its typings leave out.
const savedIterate = (book: XLSX.WorkBook): unknown => {
  const calcPr: unknown = book.Workbook && "CalcPr" in book.Workbook ? book.Workbook.CalcPr : undefined;
  return isRecord(calcPr) ? calcPr["iterate"] : undefined;
};

describe("an .xlsx download", () => {
  it("writes calcPr iterate with the count and change, opened again as the same setting and values", () => {
    const { book, opened } = downloadedAndOpened([sheet([["=A1+1"]], SETTING), sheet([["=S!A1*2"]], undefined, "T")]);
    assert.equal(savedIterate(book), "1");
    assert.deepEqual(opened[0]?.iterativeCalculation, SETTING);
    assert.equal(opened[1]?.iterativeCalculation, undefined);
    assert.equal(book.Sheets["S"]?.["A1"]?.v, SETTING.maxIterations, "the saved value is the iterated one");
  });

  it("writes no iterate without the setting, or with it off", () => {
    [undefined, { enabled: false }].forEach((setting) => {
      const { book, opened } = downloadedAndOpened([sheet([[1, "=A1*2"]], setting)]);
      assert.notEqual(savedIterate(book), "1");
      assert.equal(opened[0]?.iterativeCalculation, undefined);
    });
  });
});

describe("an .xlsx import", () => {
  it("puts a workbook's iterate on its first sheet", () => {
    const bytes = xlsxBytes([
      ["A", { A1: { t: "n", v: 1 }, "!ref": "A1" }],
      ["B", { A1: { t: "n", v: 2 }, "!ref": "A1" }],
    ]);
    const book = readBook(bytes);
    const opened = workbookImport({ ...book, Workbook: { ...book.Workbook, CalcPr: { iterate: "1", iterateCount: "30", iterateDelta: "0.01" } } }).sheets;
    assert.deepEqual(opened[0]?.iterativeCalculation, { enabled: true, maxIterations: 30, maxChange: 0.01 });
    assert.equal(opened[1]?.iterativeCalculation, undefined);
    assert.equal(workbookImport(book).sheets[0]?.iterativeCalculation, undefined);
  });
});
