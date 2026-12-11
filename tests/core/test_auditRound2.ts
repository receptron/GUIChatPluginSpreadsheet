// The asked-for audit's further rules: Excel's unlocked formula cells, calculated-column exceptions and
// two-digit-year text dates, and the lists to review, volatile calls and constants in a run of formulas.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { volatileCalls } from "../../src/core/volatileCalls.js";
import { isTwoDigitYearDate } from "../../src/core/textDates.js";
import { unlockedFormulaCells } from "../../src/core/unlockedFormulas.js";
import { calculatedColumnExceptions } from "../../src/core/calculatedColumns.js";
import { arithmeticConstants, MIN_RUN, patternConstants } from "../../src/core/patternConstants.js";
import { executeSpreadsheet } from "../../src/core/plugin.js";
import { auditGrid, columnOf, type GridValue } from "./auditGrid.js";
import { forTrials, pick, type Random } from "../engine/seededRandom.js";

describe("volatileCalls", () => {
  it("names each volatile function called, once, without case or Excel's _xlfn. prefix", () => {
    assert.deepEqual(volatileCalls('=OFFSET(A1,1,0)+indirect("B"&ROW())+OFFSET(A2,0,0)'), ["OFFSET", "INDIRECT"]);
    assert.deepEqual(volatileCalls('=_xlfn.RANDARRAY(3)+NOW( )+TODAY()+RAND()+RANDBETWEEN(1,6)+CELL("row")+INFO("osversion")'), [
      "RANDARRAY",
      "NOW",
      "TODAY",
      "RAND",
      "RANDBETWEEN",
      "CELL",
      "INFO",
    ]);
  });

  it("names nothing for other calls, a name that is not called, text, or no formula", () => {
    assert.deepEqual(volatileCalls('=SUMIF(A1:A3,">0")+SUM(NOW_RATE)+LEN("TODAY()")'), []);
    assert.deepEqual(volatileCalls(""), []);
    assert.deepEqual(volatileCalls("=Sheet!OFFSET"), []);
  });
});

describe("isTwoDigitYearDate", () => {
  it("flags text dates written with a two-digit year", () => {
    ["1/1/31", "12/31/99", "31-Jan-31", " 2/3/04 "].forEach((text) => assert.equal(isTwoDigitYearDate(text), true, text));
  });

  it("leaves four-digit years, text that is no date, and impossible dates", () => {
    ["1/1/2031", "2031-01-01", "Jan 1, 2031", "hello", "", "13/13/31", "2/30/31", "1/1", "12345"].forEach((text) =>
      assert.equal(isTwoDigitYearDate(text), false, text),
    );
  });
});

describe("unlockedFormulaCells", () => {
  const cells = [
    { row: 0, col: 0 },
    { row: 2, col: 3 },
    { row: 5, col: 1 },
  ];

  it("names formula cells inside an unlocked area of a protected sheet, edges included", () => {
    assert.deepEqual(unlockedFormulaCells(cells, [{ top: 2, left: 1, bottom: 5, right: 3 }]), cells.slice(1));
  });

  it("names none when the sheet is not protected, nothing is unlocked, or there are no formulas", () => {
    assert.deepEqual(unlockedFormulaCells(cells, null), []);
    assert.deepEqual(unlockedFormulaCells(cells, []), []);
    assert.deepEqual(unlockedFormulaCells([], [{ top: 0, left: 0, bottom: 9, right: 9 }]), []);
  });
});

const TABLE = { name: "Sales", columns: ["Qty", "Price", "Total"], firstCol: 0, firstDataRow: 1, lastDataRow: 5 };
const tableGrid = (totals: GridValue[]): GridValue[][] => [["Qty", "Price", "Total"], ...totals.map((total, index) => [index + 1, 10, total])];

describe("calculatedColumnExceptions", () => {
  it("names a formula of another form and a value typed over the column's formula, with the formula it should hold", () => {
    const grid = tableGrid(["=A2*B2", "=A3*B3", "=A4+B4", 7, "=A6*B6"]);
    assert.deepEqual(calculatedColumnExceptions(auditGrid(grid), TABLE), [
      { cell: { row: 3, col: 2 }, table: "Sales", column: "Total", expected: "=A4*B4", written: "=A4+B4" },
      { cell: { row: 4, col: 2 }, table: "Sales", column: "Total", expected: "=A5*B5", written: null },
    ]);
  });

  it("reads structured references as one form, and leaves blanks", () => {
    const grid = tableGrid(["=[@Qty]*[@Price]", "=[@Qty]*[@Price]", null, "=[@Qty]*[@Price]", "=[@Qty]*[@Price]"]);
    assert.deepEqual(calculatedColumnExceptions(auditGrid(grid), TABLE), []);
  });

  it("finds no calculated column without a form in more than half the rows, two at least", () => {
    assert.deepEqual(calculatedColumnExceptions(auditGrid(tableGrid(["=A2*B2", "=A3*B3", 5, 6, null])), TABLE), []);
    assert.deepEqual(calculatedColumnExceptions(auditGrid(tableGrid(["=A2*B2", null, null, null, null])), TABLE), []);
    assert.deepEqual(calculatedColumnExceptions(auditGrid([["Qty"]]), { ...TABLE, lastDataRow: 0, firstDataRow: 1 }), []);
  });
});

describe("arithmeticConstants", () => {
  it("takes numbers that + - * / work on, a percent kept, each once", () => {
    assert.deepEqual(arithmeticConstants("=B2*1.08"), ["1.08"]);
    assert.deepEqual(arithmeticConstants("=12*B2+B3/12-5%*C1"), ["12", "5%"]);
    assert.deepEqual(arithmeticConstants("=-7+A1"), ["7"]);
    assert.deepEqual(arithmeticConstants("=A1*-2"), ["2"]);
    assert.deepEqual(arithmeticConstants("=5%+B1"), ["5%"]);
    assert.deepEqual(arithmeticConstants("=A1*1%"), ["1%"]);
    assert.deepEqual(arithmeticConstants("=A1*100%"), []);
    assert.deepEqual(arithmeticConstants("=A1*0%+B1*1"), []);
    assert.deepEqual(arithmeticConstants("=SUM(B1*2)"), ["2"], "arithmetic inside an argument is still a constant written in");
  });

  it("leaves 0 and 1, function arguments, numbers in text or references, and a lone number", () => {
    assert.deepEqual(arithmeticConstants("=A1+1-0"), []);
    assert.deepEqual(arithmeticConstants("=ROUND(A1,2)+VLOOKUP(A1,B:C,2,FALSE)+ROUND(A1,-2)"), []);
    assert.deepEqual(arithmeticConstants('=A1&"*3"+B12'), []);
    assert.deepEqual(arithmeticConstants("=42"), []);
    assert.deepEqual(arithmeticConstants("=-2"), []);
    assert.deepEqual(arithmeticConstants("=-5%"), []);
    assert.deepEqual(arithmeticConstants(""), []);
  });
});

describe("patternConstants", () => {
  it("names a run down a column of one form writing a constant, and a run along a row of cells in no column run", () => {
    const grid = [...columnOf(["=A1*1.08", "=A2*1.08", "=A3*1.08", "=A4*1.08"]), [null, null, null, "=A5*3", "=B5*3", "=C5*3"]];
    assert.deepEqual(patternConstants(auditGrid(grid)), [
      { first: { row: 0, col: 2 }, last: { row: 3, col: 2 }, formula: "=A1*1.08", constants: ["1.08"] },
      { first: { row: 4, col: 3 }, last: { row: 4, col: 5 }, formula: "=A5*3", constants: ["3"] },
    ]);
  });

  it(`names nothing for runs shorter than ${MIN_RUN}, a run broken by another form, or a pattern reading its rate from a cell`, () => {
    assert.deepEqual(patternConstants(auditGrid(columnOf(["=A1*1.08", "=A2*1.08"]))), []);
    assert.deepEqual(patternConstants(auditGrid(columnOf(["=A1*1.08", "=A2*1.09", "=A3*1.08", "=A4*1.09"]))), []);
    assert.deepEqual(patternConstants(auditGrid(columnOf(["=A1*$E$1", "=A2*$E$1", "=A3*$E$1"]))), []);
    assert.deepEqual(patternConstants(auditGrid([])), []);
  });
});

const CONSTANT_SEED = 1489;
const TRIALS = 200;

/** A column of `length` copies of a formula, its rate written in (`=A1*rate`) or read from a cell (`=A1*$E$1`). */
function generatedColumn(random: Random): { grid: GridValue[][]; written: boolean; length: number } {
  const length = 1 + Math.floor(random() * 6);
  const written = random() < 0.5;
  const rate = pick(random, ["1.08", "12", "0.5", "3%"]);
  const operator = pick(random, ["*", "/", "+", "-"]);
  return { grid: columnOf(Array.from({ length }, (_, row) => `=A${row + 1}${operator}${written ? rate : "$E$1"}`)), written, length };
}

describe(`patternConstants over generated columns (seed ${CONSTANT_SEED})`, () => {
  it(`finds a run exactly when the rate is written in and the run holds ${MIN_RUN} formulas or more`, () => {
    forTrials(CONSTANT_SEED, TRIALS, (random) => {
      const { grid, written, length } = generatedColumn(random);
      const found = patternConstants(auditGrid(grid));
      assert.equal(found.length, written && length >= MIN_RUN ? 1 : 0, `seed ${CONSTANT_SEED}: ${JSON.stringify(grid)}`);
    });
  });
});

describe("the audit asked for", () => {
  const rows = Array.from({ length: 4 }, (_, index) => [{ v: index + 1 }, { v: 10 }, { v: `=A${index + 2}*B${index + 2}` }, { v: `=A${index + 2}*1.08` }]);
  const model = {
    name: "Model",
    data: [[{ v: "Qty" }, { v: "Price" }, { v: "Total" }, { v: "Taxed" }], ...rows, [{ v: "1/1/31", f: "@" }, { v: "=OFFSET(A1,1,0)" }]],
    tables: [{ name: "Sales", range: "A1:C5" }],
    protection: { unlocked: ["B6"] },
  };
  const auditOf = async (sheet: typeof model): Promise<string> => (await executeSpreadsheet({}, { title: "T", sheets: [sheet], audit: true })).message;

  it("adds Excel's rules for text dates, unlocked formula cells and calculated columns, then constants and volatile calls", async () => {
    const message = await auditOf(model);
    assert.match(message, /A6 holds the text date "1\/1\/31", whose two-digit year a formula may read in the wrong century/);
    assert.match(message, /B6 holds a formula but is unlocked on this protected sheet/);
    assert.match(message, /D2:D5 write the constant 1\.08 into each formula \(=A2\*1\.08\); move it to an input cell/);
    assert.match(message, /OFFSET \(volatile: recalculated at every change\) is called in B6\./);
    const changed = structuredClone(model);
    const third = changed.data[3];
    if (third) third[2] = { v: "=A4+B4" };
    assert.match(
      await auditOf(changed),
      /C4 =A4\+B4 differs from C3 and C5, whose pattern gives =A4\*B4 here/,
      "the region rule names it first, as Excel shows one indicator",
    );
  });

  it("names a calculated-column exception the region rule leaves: text typed over the column's formula", async () => {
    const changed = structuredClone(model);
    const last = changed.data[4];
    if (last) last[2] = { v: "n/a" };
    assert.match(await auditOf(changed), /C5 holds a value in the calculated column Sales\[Total\], whose formula gives =A5\*B5 here/);
  });

  it("names a cell once among Excel's rules, but keeps it in a review list", async () => {
    const changed = structuredClone(model);
    const last = changed.data[4];
    if (last) last[2] = { v: "1/1/31", f: "@" };
    const message = await auditOf(changed);
    assert.match(message, /C5 holds a value in the calculated column Sales\[Total\]/);
    assert.doesNotMatch(message, /C5 holds the text date/);
    const plain = await auditOf(model);
    assert.match(plain, /B6 holds a formula but is unlocked/);
    assert.match(plain, /OFFSET \(volatile: recalculated at every change\) is called in B6\./);
  });

  it("leaves the always-on note as it was: none of these rules run without audit", async () => {
    const message = (await executeSpreadsheet({}, { title: "T", sheets: [model] })).message;
    assert.doesNotMatch(message, /text date|unlocked|volatile|constant|calculated column/);
  });
});
