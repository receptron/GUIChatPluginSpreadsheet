// What-if data tables over a workbook, as presentSpreadsheet answers the agent that asked.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  SENSITIVITY_LIMITS,
  SENSITIVITY_REQUESTS,
  sensitivityCells,
  sensitivityCellsNote,
  sensitivityTable,
  valueCombinations,
  type LocatedSensitivity,
} from "../../src/core/sensitivityCells.js";
import { executeSpreadsheet } from "../../src/core/plugin.js";
import { loadCustomFunctions } from "../../src/engine/customFunctions.js";
import { calculatedWorkbook, locateCell, type NamedCell, type Workbook } from "../../src/core/workbookCells.js";
import { valueText } from "../../src/core/explainText.js";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.js";
import type { SpreadsheetArgs, SpreadsheetCellValue, SpreadsheetSheet } from "../../src/core/types.js";
import { sheet } from "./writtenSheet.js";
import { pick, seededRandom } from "../engine/seededRandom.js";

type Input = { cell: string; values: SpreadsheetCellValue[] };

const tableOne = (sheets: SpreadsheetSheet[], cells: string[], inputs: Input[]): string => sensitivityCells(sheets, [{ cells, inputs }])[0] ?? "";

const LOAN_MONTHS = 360;
const LOAN = 200_000;
const MONTHS_A_YEAR = 12;
const WORKBOOK = [
  sheet("Inputs", [
    ["Rate", 0.05],
    ["Months", LOAN_MONTHS],
    ["Loan", LOAN],
    ["Name", "abc"],
    ["Double", "=B2*2"],
    ["Empty", ""],
  ]),
  sheet("Model", [["=PMT(Inputs!B1/12,Inputs!B2,-Inputs!B3)", "=A1*Inputs!B2", '=IF(Inputs!B1>0.05,"high","low")', "=1/(Inputs!B1-0.05)", "=Inputs!B6+1"]]),
];

/** The payment formula worked by hand, as the reference PMT should equal. */
const payment = (yearlyRate: number, months: number, loan: number): number => {
  const rate = yearlyRate / MONTHS_A_YEAR;
  return (loan * rate) / (1 - (1 + rate) ** -months);
};
const numbersIn = (line: string): number[] => (line.split(": ")[1] ?? "").split(", ").map(Number);
const RELATIVE = 1e-12;
const near = (actual: number, expected: number): boolean => Math.abs(actual - expected) <= RELATIVE * Math.abs(expected);

describe("a data table over one input", () => {
  it("lists each output for each value, and leaves the workbook unchanged", () => {
    const sheets = structuredClone(WORKBOOK);
    const text = tableOne(sheets, ["Model!C1", "Model!D1"], [{ cell: "Inputs!B1", values: [0.04, 0.05, 0.06] }]);
    assert.equal(
      text,
      [
        "Data table of Model!C1, Model!D1 over Inputs!B1 (the workbook is unchanged):",
        `  - Inputs!B1 = 0.04: Model!C1 = "low", Model!D1 = ${1 / (0.04 - 0.05)}`,
        '  - Inputs!B1 = 0.05: Model!C1 = "low", Model!D1 = #DIV/0!',
        `  - Inputs!B1 = 0.06: Model!C1 = "high", Model!D1 = ${1 / (0.06 - 0.05)}`,
      ].join("\n"),
    );
    assert.deepEqual(sheets, WORKBOOK);
  });

  it("gives Microsoft's example: a loan's payment for each interest rate, as the payment formula worked by hand", () => {
    const rates = [0.04, 0.045, 0.05, 0.055, 0.06];
    const lines = tableOne(WORKBOOK, ["Model!A1"], [{ cell: "Inputs!B1", values: rates }])
      .split("\n")
      .slice(1);
    assert.equal(lines.length, rates.length);
    lines.forEach((line, index) => {
      const [paid] = numbersIn(line.replace("Model!A1 = ", ""));
      assert.ok(near(paid ?? Number.NaN, payment(rates[index] ?? 0, LOAN_MONTHS, LOAN)), line);
    });
  });

  it("writes into a blank input cell, and sees the workbook's own functions", async () => {
    assert.match(tableOne(WORKBOOK, ["Model!E1"], [{ cell: "Inputs!B6", values: [2] }]), /Inputs!B6 = 2: Model!E1 = 3$/);
    const sheets: SpreadsheetSheet[] = [{ ...sheet("S", [[2, "=TRIPLE(A1)"]]), functions: [{ name: "TRIPLE", params: ["x"], body: "return x * 3;" }] }];
    const functions = await loadCustomFunctions(sheets);
    try {
      assert.match(sensitivityCells(sheets, [{ cells: ["B1"], inputs: [{ cell: "A1", values: [5] }] }], functions)[0] ?? "", /S!A1 = 5: S!B1 = 15$/);
    } finally {
      functions.dispose();
    }
  });
});

describe("a data table over two inputs", () => {
  it("gives each output as a grid: a line per value of the first input, a column per value of the second", () => {
    const rates = [0.04, 0.06];
    const terms = [180, 360];
    const text = tableOne(
      WORKBOOK,
      ["Model!A1", "Model!B1"],
      [
        { cell: "Inputs!B1", values: rates },
        { cell: "Inputs!B2", values: terms },
      ],
    );
    const lines = text.split("\n");
    assert.equal(lines[0], "Data table of Model!A1, Model!B1 over Inputs!B1 and Inputs!B2 (the workbook is unchanged):");
    assert.equal(lines[1], "  - Model!A1, by Inputs!B1 (rows) and Inputs!B2 = 180, 360 (columns):");
    assert.equal(lines[4], "  - Model!B1, by Inputs!B1 (rows) and Inputs!B2 = 180, 360 (columns):");
    rates.forEach((rate, row) => {
      const payments = numbersIn(lines[2 + row] ?? "");
      const totals = numbersIn(lines[5 + row] ?? "");
      assert.ok((lines[2 + row] ?? "").startsWith(`    - Inputs!B1 = ${rate}: `));
      terms.forEach((months, column) => {
        assert.ok(near(payments[column] ?? Number.NaN, payment(rate, months, LOAN)), lines[2 + row]);
        assert.ok(near(totals[column] ?? Number.NaN, payment(rate, months, LOAN) * months), lines[5 + row]);
      });
    });
  });
});

const refused = (cells: string[], inputs: Input[]): string => tableOne(WORKBOOK, cells, inputs);
const rate = (values: SpreadsheetCellValue[] = [1]): Input => ({ cell: "Inputs!B1", values });

/** A data table over S!A1, holding `input`, of S!B1 = A1*2. */
const doubled = (input: SpreadsheetCellValue): string => tableOne([sheet("S", [[input, "=A1*2"]])], ["S!B1"], [{ cell: "S!A1", values: [1, 2] }]);

describe("an input cell holding text, a number written as text, or a logical", () => {
  it("is changed like one holding a number: the value written replaces it", () => {
    const expected = doubled(15);
    assert.match(expected, /S!A1 = 2: S!B1 = 4$/);
    [" 15", "15", "007", "abc", true, ""].forEach((input) => assert.equal(doubled(input), expected, String(input)));
  });
});

describe("a data table over text and logical values", () => {
  const REGIONS = [
    sheet("Inputs", [["East"], [true]]),
    sheet("Model", [['=IFERROR(MATCH(Inputs!A1,{"East","West"},0),"none")', '=IF(Inputs!A2,"on","off")&Inputs!A1']]),
  ];

  it("lists each output for each value, each value shown as the reply shows a value", () => {
    assert.equal(
      tableOne(REGIONS, ["Model!A1", "Model!B1"], [{ cell: "Inputs!A1", values: ["West", "North", 3, false] }]),
      [
        "Data table of Model!A1, Model!B1 over Inputs!A1 (the workbook is unchanged):",
        '  - Inputs!A1 = "West": Model!A1 = 2, Model!B1 = "onWest"',
        '  - Inputs!A1 = "North": Model!A1 = "none", Model!B1 = "onNorth"',
        '  - Inputs!A1 = 3: Model!A1 = "none", Model!B1 = "on3"',
        '  - Inputs!A1 = FALSE: Model!A1 = "none", Model!B1 = "onFALSE"',
      ].join("\n"),
    );
  });

  it("gives a grid over a text input and a logical one", () => {
    assert.equal(
      tableOne(
        REGIONS,
        ["Model!B1"],
        [
          { cell: "Inputs!A1", values: ["East", "West"] },
          { cell: "Inputs!A2", values: [true, false] },
        ],
      ),
      [
        "Data table of Model!B1 over Inputs!A1 and Inputs!A2 (the workbook is unchanged):",
        "  - Model!B1, by Inputs!A1 (rows) and Inputs!A2 = TRUE, FALSE (columns):",
        '    - Inputs!A1 = "East": "onEast", "offEast"',
        '    - Inputs!A1 = "West": "onWest", "offWest"',
      ].join("\n"),
    );
  });
});

describe("a data table that cannot run says why", () => {
  it("for input cells that hold a formula, or the same cell twice", () => {
    assert.equal(
      refused(["Model!A1"], [{ cell: "Inputs!B5", values: [1] }]),
      "Data table not run: Inputs!B5 holds a formula; a data table changes a cell that holds a value.",
    );
    assert.equal(refused(["Model!A1"], [rate(), { cell: "inputs!b1", values: [1] }]), "Data table not run: both input cells are Inputs!B1.");
  });

  it("for output cells that hold no formula, or are an input", () => {
    assert.equal(refused(["Inputs!B2"], [rate()]), "Data table not run: Inputs!B2 holds no formula, so no input changes it.");
    assert.equal(refused(["Inputs!B1"], [rate()]), "Data table not run: Inputs!B1 is both an output and an input cell.");
  });

  it("for sizes out of bounds", () => {
    const many = Array.from({ length: SENSITIVITY_LIMITS.outputs + 1 }, () => "Model!A1");
    assert.equal(refused([], [rate()]), "Data table not run: it names no output cell.");
    assert.equal(refused(many, [rate()]), `Data table not run: it names ${many.length} output cells; at most ${SENSITIVITY_LIMITS.outputs}.`);
    assert.equal(refused(["Model!A1"], []), "Data table not run: it names 0 input cells; a data table takes one or two.");
    assert.equal(refused(["Model!A1"], [rate(), rate(), rate()]), "Data table not run: it names 3 input cells; a data table takes one or two.");
    assert.equal(refused(["Model!A1"], [rate([])]), `Data table not run: Inputs!B1 is given 0 values; each input takes 1 to ${SENSITIVITY_LIMITS.values}.`);
    const tooMany = Array.from({ length: SENSITIVITY_LIMITS.values + 1 }, (_, index) => index);
    assert.match(refused(["Model!A1"], [rate(tooMany)]), new RegExp(`is given ${tooMany.length} values`));
  });

  it("for a cell that is not there", () => {
    assert.equal(refused(["Nope!A1"], [rate()]), 'Data table: Nope!A1: the workbook has no sheet named "Nope".');
    assert.equal(refused(["Model!A1"], [{ cell: "B1:B2", values: [1] }]), 'Data table: "B1:B2" is not one cell such as Summary!B4.');
    assert.match(refused(["Model!A1"], [{ cell: "XFE1", values: [1] }]), /^Data table: "XFE1" is not a cell: /);
  });
});

describe("the requests", () => {
  it("are run at most SENSITIVITY_REQUESTS a reply", () => {
    const request = { cells: ["Model!A1"], inputs: [{ cell: "Inputs!B1", values: [0.05] }] };
    const lines = sensitivityCells(
      WORKBOOK,
      Array.from({ length: SENSITIVITY_REQUESTS + 2 }, () => request),
    );
    assert.equal(lines.length, SENSITIVITY_REQUESTS + 1);
    assert.equal(lines.at(-1), `2 more data table(s) not run: at most ${SENSITIVITY_REQUESTS} a reply.`);
  });

  it("stop at the time limit, by the clock given, and count what was left", () => {
    const clock = { now: 0 };
    const tick = (): number => {
      clock.now += SENSITIVITY_LIMITS.timeMs / 4;
      return clock.now;
    };
    const values = [1, 2, 3, 4, 5, 6];
    const text = sensitivityCells(WORKBOOK, [{ cells: ["Model!A1"], inputs: [{ cell: "Inputs!B2", values }] }], undefined, tick)[0] ?? "";
    const calculated = text.split("\n").filter((line) => line.startsWith("  - Inputs!B2 = ")).length;
    assert.ok(calculated > 0 && calculated < values.length, text);
    assert.match(
      text,
      new RegExp(`\\n  - ${values.length - calculated} more value\\(s\\) not calculated: the time limit of ${SENSITIVITY_LIMITS.timeMs} ms was reached\\.$`),
    );
  });
});

describe("valueCombinations", () => {
  it("pairs each value of the first list with each of the second, the first changing slowest", () => {
    assert.deepEqual(valueCombinations([[1, 2]]), [[1], [2]]);
    assert.deepEqual(
      valueCombinations([
        [1, 2],
        [3, 4, 5],
      ]),
      [
        [1, 3],
        [1, 4],
        [1, 5],
        [2, 3],
        [2, 4],
        [2, 5],
      ],
    );
    assert.deepEqual(valueCombinations([]), [[]]);
    assert.deepEqual(valueCombinations([[1], []]), []);
  });
});

const TEMPLATES = [
  "={a}+{b}*{c}",
  "={a}^2-{b}",
  "=IF({a}>{b},{c},-{c})",
  "=1/({a}-{b})",
  "=MAX({a},{b})*SQRT({c})",
  '={a}&"x"',
  "=ROUND({a}/3,2)+Model!A1",
  '=IF({a}="East",{b},{c})',
  '=IFERROR(MATCH({a},{"East","West",TRUE,3},0),-1)',
  "=IF({a},LEN({b}),N({c}))",
  "=ISTEXT({a})+ISLOGICAL({b})*2",
  "=COUNTA({a},{b},{c})",
];
const INPUT_NAMES = ["Inputs!A1", "Inputs!A2", "Inputs!A3"];
const SMALL_VALUES = [-2, -1, 0, 1, 2, 3, 0.5];
const TEXT_VALUES = ["East", "West", "", "3", " 2 ", "TRUE"];
const LOGICAL_VALUES = [true, false];
const INPUT_VALUES: readonly SpreadsheetCellValue[] = [...SMALL_VALUES, ...TEXT_VALUES, ...LOGICAL_VALUES];
const MODELS = 40;

/** A model of a few formulas over three input cells, on a sheet of their own. */
function generatedModel(random: () => number): SpreadsheetSheet[] {
  const formula = (): string => pick(random, TEMPLATES).replace(/\{[abc]\}/g, () => pick(random, INPUT_NAMES));
  const firstRow = ["=Inputs!A1*Inputs!A2", formula(), formula(), formula()];
  return [sheet("Inputs", [[pick(random, INPUT_VALUES)], [pick(random, INPUT_VALUES)], [""]]), sheet("Model", [firstRow])];
}

/** The workbook's value at `output` after writing `values` into the sheets as written, calculated afresh. */
function freshValue(sheets: SpreadsheetSheet[], written: { cell: NamedCell; value: SpreadsheetCellValue }[], output: NamedCell): unknown {
  const copy = structuredClone(sheets);
  written.forEach(({ cell, value }) => {
    const data = copy[cell.sheet]?.data;
    if (!data) return;
    const row = Array.from({ length: Math.max(data[cell.row]?.length ?? 0, cell.col + 1) }, (_, col) => data[cell.row]?.[col] ?? { v: "" });
    row[cell.col] = { v: value };
    data[cell.row] = row;
  });
  return calculatedWorkbook(copy, NO_CUSTOM_FUNCTIONS).calculated[output.sheet]?.[output.row]?.[output.col];
}

const located = (workbook: Workbook, written: string): NamedCell => {
  const cell = locateCell(workbook, written);
  if (typeof cell === "string") throw new Error(cell);
  return cell;
};

const SEED = Number(process.env["SENSITIVITY_SEED"] ?? Date.now() % 1_000_000) || 1;

describe(`over generated models (seed ${SEED}; rerun with SENSITIVITY_SEED)`, () => {
  it("each value equals the output calculated after writing the input values into the workbook", () => {
    const seed = SEED;
    const random = seededRandom(seed);
    const reached = new Set<string>();
    Array.from({ length: MODELS }).forEach((_, model) => {
      const sheets = generatedModel(random);
      const workbook = calculatedWorkbook(sheets, NO_CUSTOM_FUNCTIONS);
      const inputs = [pick(random, INPUT_NAMES), pick(random, INPUT_NAMES)].filter((name, index, all) => all.indexOf(name) === index);
      const request: LocatedSensitivity = {
        outputs: ["Model!B1", "Model!C1", "Model!D1"].map((name) => located(workbook, name)),
        inputs: inputs.map((name) => ({ cell: located(workbook, name), values: [pick(random, INPUT_VALUES), pick(random, INPUT_VALUES)] })),
      };
      const table = sensitivityTable(workbook, request, () => 0);
      assert.equal(table.skipped, 0);
      table.rows.forEach((row) => {
        const written = request.inputs.map((input, index) => ({ cell: input.cell, value: row.at[index] ?? 0 }));
        row.at.forEach((value) => reached.add(typeof value));
        request.outputs.forEach((output, index) => {
          assert.equal(valueText(row.values[index]), valueText(freshValue(sheets, written, output)), `seed ${seed}, model ${model}, at ${row.at.join(", ")}`);
        });
      });
    });
    assert.deepEqual([...reached].toSorted(), ["boolean", "number", "string"], `seed ${seed}: every kind of value tried`);
  });
});

describe("the reply", () => {
  it("lists them, or says nothing when none were asked for", () => {
    assert.deepEqual(sensitivityCells(WORKBOOK, []), []);
    assert.equal(sensitivityCellsNote([]), "");
    assert.equal(sensitivityCellsNote(["a"]), "\nData tables asked for:\n- a");
  });

  it("carries them from presentSpreadsheet, and the workbook it shows is unchanged", async () => {
    const sheets = structuredClone(WORKBOOK);
    const args: SpreadsheetArgs = { title: "T", sheets, sensitivity: [{ cells: ["Model!C1"], inputs: [{ cell: "Inputs!B1", values: [0.06, "abc", true] }] }] };
    const result = await executeSpreadsheet({}, args);
    assert.match(
      result.message,
      /\nData tables asked for:\n- Data table of Model!C1 over Inputs!B1 \(the workbook is unchanged\):\n {2}- Inputs!B1 = 0\.06: Model!C1 = "high"\n {2}- Inputs!B1 = "abc": Model!C1 = "high"\n {2}- Inputs!B1 = TRUE: Model!C1 = "high"/,
    );
    assert.deepEqual(sheets, WORKBOOK);
    assert.deepEqual(result.data?.sheets, WORKBOOK);
    const plain = await executeSpreadsheet({}, { title: "T", sheets: structuredClone(WORKBOOK) });
    assert.doesNotMatch(plain.message, /Data table/);
  });
});
