// Data tables drawn into a sheet's cells (#1091), as Excel's What-If Analysis > Data Table draws them:
// Microsoft's worked examples, every way a table is not drawn, and a property over generated models.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import "../../src/engine/functions/index.js";
import { calculatedWorkbook } from "../../src/core/workbookCells.js";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.js";
import { valueText } from "../../src/core/explainText.js";
import { DATA_TABLE_LIMITS } from "../../src/engine/dataTables.js";
import { calculateSheet } from "../../src/engine/index.js";
import { toEngineSheet } from "../../src/core/engineSheets.js";
import type { SpreadsheetSheet, StorableCell } from "../../src/core/types.js";
import { pick, seededRandom, type Random } from "../engine/seededRandom.js";
import { samples } from "../../src/core/samples.js";
import { dataTableProblems } from "../../src/core/dataTableProblems.js";

const MONTHS_A_YEAR = 12;
const LOAN = 225_000;
const MONTHS = 360;
const SHORT_MONTHS = 180;
const RATES = [0.04, 0.05, 0.06];
const CLOSE = 1e-9;

/** A loan's monthly payment worked by hand: P·r / (1 − (1 + r)^−n), r the monthly rate. */
const payment = (rate: number, months: number, loan: number): number => {
  const monthly = rate / MONTHS_A_YEAR;
  return (loan * monthly) / (1 - (1 + monthly) ** -months);
};

/** Each sheet's calculated values. */
const calculated = (sheets: SpreadsheetSheet[]): unknown[][][] => calculatedWorkbook(sheets, NO_CUSTOM_FUNCTIONS).calculated;

const at = (values: unknown[][][], sheet: number, address: string): unknown => {
  const col = address.charCodeAt(0) - "A".charCodeAt(0);
  const row = Number(address.slice(1)) - 1;
  return values[sheet]?.[row]?.[col];
};

const assertClose = (actual: unknown, expected: number, label: string): void => {
  assert.equal(typeof actual, "number", `${label}: ${String(actual)}`);
  assert.ok(Math.abs(Number(actual) - expected) <= CLOSE * Math.abs(expected), `${label}: ${String(actual)} vs ${expected}`);
};

// Microsoft's layout: rate in B3, term in B4, loan in B5, the payment =PMT(B3/12,B4,-B5); the table's
// first row (row 2) and its values in column C (C3:C5) are given by each example.
const PMT_FORMULA: StorableCell = { v: "=PMT(B3/12,B4,-B5)" };

const loanSheet = (secondRow: StorableCell[], loan = LOAN): StorableCell[][] => [
  [],
  secondRow,
  [null, RATES[1] ?? 0, RATES[0] ?? 0],
  [null, MONTHS, RATES[1] ?? 0],
  [null, loan, RATES[2] ?? 0],
];

describe("Microsoft's data table examples", () => {
  it("one input down a column, two formulas: each row is the payment and the interest at that rate", () => {
    const data = loanSheet([null, null, null, PMT_FORMULA, { v: "=B3*B5" }]);
    const values = calculated([{ name: "Loan", data, dataTables: [{ range: "C2:E5", columnInput: "B3" }] }]);
    RATES.forEach((rate, index) => {
      assertClose(at(values, 0, `D${index + 3}`), payment(rate, MONTHS, LOAN), `D${index + 3}`);
      assertClose(at(values, 0, `E${index + 3}`), rate * LOAN, `E${index + 3}`);
    });
    assertClose(at(values, 0, "D2"), payment(RATES[1] ?? 0, MONTHS, LOAN), "the formula itself keeps the input's own value");
  });

  it("one input along a row: each column is the payment at that rate", () => {
    const data: StorableCell[][] = [[], [null, null, null, ...RATES], [null, RATES[1] ?? 0, PMT_FORMULA], [null, MONTHS], [null, LOAN]];
    const values = calculated([{ name: "Loan", data, dataTables: [{ range: "C2:F3", rowInput: "B3" }] }]);
    RATES.forEach((rate, index) =>
      assertClose(at(values, 0, `${String.fromCharCode("D".charCodeAt(0) + index)}3`), payment(rate, MONTHS, LOAN), `rate ${rate}`),
    );
  });

  it("two inputs: rates down C3:C5 and terms along D2:E2 fill D3:E5", () => {
    const data = loanSheet([null, null, PMT_FORMULA, SHORT_MONTHS, MONTHS]);
    const values = calculated([{ name: "Loan", data, dataTables: [{ range: "C2:E5", rowInput: "B4", columnInput: "B3" }] }]);
    RATES.forEach((rate, index) => {
      assertClose(at(values, 0, `D${index + 3}`), payment(rate, SHORT_MONTHS, LOAN), `D${index + 3}`);
      assertClose(at(values, 0, `E${index + 3}`), payment(rate, MONTHS, LOAN), `E${index + 3}`);
    });
  });

  it("recalculates with the model: a changed loan moves every result", () => {
    const values = calculated([
      { name: "Loan", data: loanSheet([null, null, null, PMT_FORMULA], LOAN * 2), dataTables: [{ range: "C2:D5", columnInput: "B3" }] },
    ]);
    RATES.forEach((rate, index) => assertClose(at(values, 0, `D${index + 3}`), payment(rate, MONTHS, LOAN * 2), `D${index + 3}`));
  });
});

describe("the Loan Calculator sample", () => {
  it("draws its payment at each rate, every sample's tables drawn", () => {
    const loan = samples.find((sample) => sample.name === "Loan Calculator")?.args["sheets"];
    assert.ok(Array.isArray(loan));
    const sheets: SpreadsheetSheet[] = loan;
    const values = calculated(sheets);
    const [amount, years] = [Number(at(values, 0, "B1")), Number(at(values, 0, "B3"))];
    ["D2", "D3", "D4", "D5"].forEach((cell, index) =>
      assertClose(at(values, 0, `E${index + 2}`), payment(Number(at(values, 0, cell)), years * MONTHS_A_YEAR, amount), `E${index + 2}`),
    );
    samples.forEach((sample) => {
      const each = sample.args["sheets"];
      if (Array.isArray(each)) assert.equal(dataTableProblems(each).count, 0, sample.name);
    });
  });
});

describe("what a result holds", () => {
  it("text, logicals, errors and blanks as the formula gives them, and a cell's format kept", () => {
    const data: StorableCell[][] = [
      [null, { v: '=IF(A5>1,"big","small")' }, { v: "=A5>1" }, { v: "=1/(A5-2)" }, { v: '=""' }],
      [1, null, null, { v: "", f: "0.00" }],
      [2],
      [3],
      [1],
    ];
    const values = calculated([{ name: "S", data, dataTables: [{ range: "A1:E4", columnInput: "A5" }] }]);
    const row = (index: number): string[] => [1, 2, 3, 4].map((col) => valueText(values[0]?.[index]?.[col]));
    assert.deepEqual(row(1), ['"small"', "FALSE", "-1", '""']);
    assert.deepEqual(row(2), ['"big"', "TRUE", "#DIV/0!", '""']);
    assert.deepEqual(row(3), ['"big"', "TRUE", "1", '""']);
    const sheet = toEngineSheet({ name: "S", data, dataTables: [{ range: "A1:E4", columnInput: "A5" }] });
    assert.equal(calculateSheet(sheet, [sheet]).data[1]?.[3], "-1.00");
  });

  it("an input on the table's sheet moves a model on another sheet", () => {
    const sheets: SpreadsheetSheet[] = [
      { name: "Inputs", data: [[2], [null, { v: "=Model!A1" }], [3], [4]], dataTables: [{ range: "A2:B4", columnInput: "A1" }] },
      { name: "Model", data: [[{ v: "=Inputs!A1*10" }]] },
    ];
    const values = calculated(sheets);
    assert.deepEqual([at(values, 0, "B3"), at(values, 0, "B4")], [30, 40]);
    assert.equal(at(values, 1, "A1"), 20);
  });

  it("a table never reads results: a formula over the table's own cells sees them blank inside it", () => {
    const data: StorableCell[][] = [[null, { v: "=A4+SUM(B2:B3)" }], [1], [2], [0]];
    const values = calculated([{ name: "S", data, dataTables: [{ range: "A1:B3", columnInput: "A4" }] }]);
    assert.deepEqual([at(values, 0, "B2"), at(values, 0, "B3"), at(values, 0, "B1")], [1, 2, 3]);
  });

  it("a workbook without data tables calculates as before, its sheets passed through untouched", () => {
    const sheet = toEngineSheet({ name: "S", data: [[1, { v: "=A1*2" }]] });
    assert.equal(sheet.dataTables, undefined);
    assert.deepEqual(calculateSheet(sheet, [sheet], { skipFormatting: true }).data, [[1, 2]]);
  });
});

describe("a table that is not drawn", () => {
  const base: StorableCell[][] = [[null, { v: "=A5*2" }], [1], [2], [3], [1]];
  it("leaves its result cells as written when one of them holds something", () => {
    const data = base.map((row, index) => (index === 2 ? [2, "kept"] : row));
    const values = calculated([{ name: "S", data, dataTables: [{ range: "A1:B4", columnInput: "A5" }] }]);
    assert.deepEqual([at(values, 0, "B2"), at(values, 0, "B3"), at(values, 0, "B4")], [undefined, "kept", undefined]);
  });

  it("is a later table overlapping an earlier one, or one past the workbook's calculations", () => {
    const tables = [
      { range: "A1:B4", columnInput: "A5" },
      { range: "A1:B2", columnInput: "A5" },
    ];
    assert.deepEqual([at(calculated([{ name: "S", data: base, dataTables: tables }]), 0, "B2")], [2]);
    const rows = DATA_TABLE_LIMITS.substitutions + 1;
    const long: StorableCell[][] = [[null, { v: "=A1" }], ...Array.from({ length: rows }, (_, index): StorableCell[] => [index])];
    const values = calculated([{ name: "S", data: long, dataTables: [{ range: `A1:B${rows + 1}`, columnInput: "C1" }] }]);
    assert.equal(at(values, 0, "B2"), undefined);
  });
});

// Generated models: inputs in A1:A3 of "Model", formulas over them in row 5, a sheet "Other" reading them,
// and a table of a random orientation at A7 whose edge values are numbers, formulas, text or blanks.

const TEMPLATES = ["={a}+{b}*{c}", "={a}^2-{b}", "=IF({a}>{b},{c},-{c})", "=1/({a}-{b})", '={a}&"x"', "=Other!A1+{a}", "=ROUND({a}/3,2)"];
const INPUTS = ["A1", "A2", "A3"];
const EDGES: StorableCell[] = [-2, -1, 0, 1, 2, 0.5, { v: "=A1+1" }, "x", ""];
const SMALL = [-2, -1, 0, 1, 3];
const MODELS = 30;
const TABLE_TOP = 6;
const EDGE_COUNT = 3;
const ORIENTATIONS = ["column", "row", "both"] as const;

const formula = (random: Random): StorableCell => ({ v: pick(random, TEMPLATES).replace(/\{[abc]\}/g, () => `Model!${pick(random, INPUTS)}`) });

interface Generated {
  sheets: SpreadsheetSheet[];
  orientation: (typeof ORIENTATIONS)[number];
  rowInput: number;
  columnInput: number;
}

/** A table block at A7: formulas on its first row (or column, or corner), edge values elsewhere on its edges. */
function tableRows(random: Random, orientation: Generated["orientation"]): StorableCell[][] {
  const size = EDGE_COUNT + 1;
  return Array.from({ length: size }, (_, row) =>
    Array.from({ length: size }, (__, col): StorableCell => {
      if (row > 0 && col > 0) return null;
      const formulaHere = orientation === "column" ? row === 0 && col > 0 : orientation === "row" ? col === 0 && row > 0 : row === 0 && col === 0;
      if (formulaHere) return formula(random);
      return row === 0 && col === 0 ? null : pick(random, EDGES);
    }),
  );
}

function generated(random: Random): Generated {
  const orientation = pick(random, ORIENTATIONS);
  const rowInput = Math.floor(random() * INPUTS.length);
  const columnInput = (rowInput + 1 + Math.floor(random() * (INPUTS.length - 1))) % INPUTS.length;
  const inputs = INPUTS.map((): StorableCell[] => [pick(random, SMALL)]);
  const data: StorableCell[][] = [...inputs, [], [formula(random), formula(random)], [], ...tableRows(random, orientation)];
  const block = `A${TABLE_TOP + 1}:${String.fromCharCode("A".charCodeAt(0) + EDGE_COUNT)}${TABLE_TOP + 1 + EDGE_COUNT}`;
  const inputsOf = {
    column: { columnInput: INPUTS[columnInput] },
    row: { rowInput: INPUTS[rowInput] },
    both: { rowInput: INPUTS[rowInput], columnInput: INPUTS[columnInput] },
  }[orientation];
  const sheets = [
    { name: "Model", data, dataTables: [{ range: block, ...inputsOf }] },
    { name: "Other", data: [[{ v: "=Model!A1*Model!A2+Model!A3" }]] },
  ];
  return { sheets, orientation, rowInput, columnInput };
}

/** The value at `row`, `col` of Model after writing `writes` (input row, value) into the sheets as written, without tables, calculated afresh. */
function freshValue(sheets: SpreadsheetSheet[], writes: [number, unknown][], row: number, col: number): string {
  const copy = structuredClone(sheets).map(({ dataTables: _table, ...sheet }) => sheet);
  writes.forEach(([inputRow, value]) => {
    const data = copy[0]?.data;
    if (data) data[inputRow] = [typeof value === "number" || typeof value === "string" ? value : ""];
  });
  return valueText(calculated(copy)[0]?.[row]?.[col]);
}

/** Each result's expected value: its formula cell after writing its edge values into the inputs. */
function expectedResults(model: Generated): { row: number; col: number; expected: string }[] {
  const base = calculated(model.sheets.map(({ dataTables: _table, ...sheet }) => sheet))[0] ?? [];
  const cells = Array.from({ length: EDGE_COUNT }, (_, r) => Array.from({ length: EDGE_COUNT }, (__, c) => ({ row: TABLE_TOP + 1 + r, col: 1 + c }))).flat();
  return cells.map(({ row, col }) => {
    const rowEdge = base[TABLE_TOP]?.[col];
    const columnEdge = base[row]?.[0];
    const plan = {
      column: { writes: [[model.columnInput, columnEdge]], formula: [TABLE_TOP, col] },
      row: { writes: [[model.rowInput, rowEdge]], formula: [row, 0] },
      both: {
        writes: [
          [model.rowInput, rowEdge],
          [model.columnInput, columnEdge],
        ],
        formula: [TABLE_TOP, 0],
      },
    }[model.orientation];
    const [formulaRow = 0, formulaCol = 0] = plan.formula;
    return {
      row,
      col,
      expected: freshValue(
        model.sheets,
        plan.writes.map(([inputRow, value]): [number, unknown] => [Number(inputRow), value]),
        formulaRow,
        formulaCol,
      ),
    };
  });
}

const SEED = Number(process.env["DATA_TABLE_SEED"] ?? Date.now() % 1_000_000) || 1;

describe(`over generated models (seed ${SEED}; rerun with DATA_TABLE_SEED)`, () => {
  it("each table cell equals the output recalculated after writing that input value into the workbook", () => {
    const random = seededRandom(SEED);
    Array.from({ length: MODELS }).forEach((_, index) => {
      const model = generated(random);
      const values = calculated(model.sheets)[0] ?? [];
      expectedResults(model).forEach(({ row, col, expected }) => {
        assert.equal(valueText(values[row]?.[col]), expected, `seed ${SEED}, model ${index} (${model.orientation}), row ${row + 1} col ${col + 1}`);
      });
    });
  });
});
