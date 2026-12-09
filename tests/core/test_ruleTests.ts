import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readConditionalFormats } from "../../src/core/conditionalFormat.js";
import { extentOf } from "../../src/core/conditionalLooks.js";
import { holdsAnswer, ruleTests, type SheetCalculation } from "../../src/core/ruleTests.js";
import { calculateSheet } from "../../src/engine/index.js";
import type { SheetData, SpreadsheetCell } from "../../src/engine/types.js";
import { pick, seededRandom } from "../engine/seededRandom.js";

const calculate: SheetCalculation = (sheet, sheets) => calculateSheet(sheet, sheets, { skipFormatting: true }).data;
const cells = (rows: (string | number | boolean)[][]): SpreadsheetCell[][] => rows.map((row) => row.map((v) => ({ v })));

/** Which cells of `range` rule 1 holds at, as "row,col". */
function holding(sheets: SheetData[], sheetIndex: number, rule: Record<string, unknown>): string[] {
  const sheet = sheets[sheetIndex];
  if (sheet === undefined) throw new Error("no sheet");
  const values = calculate(sheet, sheets);
  const { formats, problems } = readConditionalFormats([{ style: { bold: true }, ...rule }], values.length);
  assert.deepEqual(problems, []);
  const holds = ruleTests(formats, { sheetName: sheet.name, sheets, extent: extentOf(values) }, calculate);
  const area = formats[0]?.area;
  if (area === undefined) return [];
  return values.flatMap((row, r) =>
    row.flatMap((_, c) => (r >= area.top && r <= area.bottom && c >= area.left && c <= area.right && holds(0, r, c) ? [`${r},${c}`] : [])),
  );
}

describe("ruleTests — formula rules through the engine", () => {
  const sheet: SheetData = {
    name: "My Sheet",
    data: cells([
      ["Item", "Plan", "Actual"],
      ["a", 10, 12],
      ["b", 10, 8],
      ["c", 5, ""],
      ["d", 5, "=1/0"],
      ["e", 5, "late"],
    ]),
  };

  it("moves the formula's relative references per cell and keeps the $ ones", () => {
    assert.deepEqual(holding([sheet], 0, { range: "A2:C6", type: "formula", formula: "=$C2<$B2" }), ["2,0", "2,1", "2,2", "3,0", "3,1", "3,2"]);
  });

  it("reads a workbook's defined names, as the sheet's own formulas do", () => {
    const withLimit: SheetData = { ...sheet, names: [{ name: "Limit", refersTo: "=9" }] };
    assert.deepEqual(holding([withLimit], 0, { range: "A2:C3", type: "formula", formula: "=$C2>Limit" }), ["1,0", "1,1", "1,2"]);
  });

  it("reads ROW() and COLUMN() where the cell is", () => {
    assert.deepEqual(holding([sheet], 0, { range: "A2:C3", type: "formula", formula: "=AND(ROW()=3,COLUMN()=2)" }), ["2,1"]);
  });

  it("takes TRUE or a non-zero number as holding; text, an error or zero do not", () => {
    assert.deepEqual(holding([sheet], 0, { range: "C2:C6", type: "formula", formula: "=C2" }), ["1,2", "2,2"]);
    [true, 1, -0.5].forEach((answer) => assert.equal(holdsAnswer(answer), true));
    [false, 0, "TRUE", "", null, undefined, Number.NaN, { code: "#N/A" }].forEach((answer) => assert.equal(holdsAnswer(answer), false, String(answer)));
  });

  it("compares a blank as zero and text above every number, as Excel's cell-value rule does", () => {
    assert.deepEqual(holding([sheet], 0, { range: "C2:C6", type: "cellValue", operator: "<", value: 9 }), ["2,2", "3,2"]);
    assert.deepEqual(holding([sheet], 0, { range: "C2:C6", type: "cellValue", operator: ">", value: 9 }), ["1,2", "5,2"]);
  });

  it("matches text without case, and finds nothing in an error", () => {
    assert.deepEqual(holding([sheet], 0, { range: "C2:C6", type: "containsText", text: "LAT" }), ["5,2"]);
    assert.deepEqual(holding([sheet], 0, { range: "A1:C6", type: "containsText", text: "a" }), ["0,1", "0,2", "1,0", "5,2"]);
  });

  it("reads a threshold from a cell, and another sheet's cells, from the rule's sheet", () => {
    const limits: SheetData = { name: "Limits", data: cells([[9]]) };
    assert.deepEqual(holding([limits, sheet], 1, { range: "C2:C3", type: "cellValue", operator: ">", value: "=Limits!$A$1" }), ["1,2"]);
    assert.deepEqual(holding([limits, sheet], 1, { range: "B2:B3", type: "cellValue", operator: "between", value: 11, value2: "=$B$2" }), ["1,1", "2,1"]);
  });

  it("reads a 3-D reference across its span of sheets at every cell", () => {
    const month = (name: string): SheetData => ({ name, data: cells([[1], [5], [1]]) });
    const own: SheetData = { name: "My Sheet", data: cells([[1], [2], [3]]) };
    assert.deepEqual(holding([month("Jan"), month("Feb"), month("Mar"), own], 3, { range: "A1:A3", type: "formula", formula: "=SUM(Jan:Mar!A1)>5" }), ["1,0"]);
  });

  it("does not hold where the formula is broken, and keeps a sheet named like the scratch sheet", () => {
    assert.deepEqual(holding([sheet], 0, { range: "A2:A3", type: "formula", formula: "=SUM(" }), []);
    const twin: SheetData = { name: "ConditionalFormatRule0_0", data: cells([[1]]) };
    assert.deepEqual(holding([sheet, twin], 1, { range: "A1", type: "formula", formula: "=A1=1" }), ["0,0"]);
  });
});

const seed = Number(process.env["RULE_TESTS_SEED"] ?? Date.now() % 1_000_000);
const CASES = 40;
const OPERATORS = [">", ">=", "<", "<=", "=", "<>", "between", "notBetween"] as const;

/** Excel's comparison for numbers, a blank read as zero. */
function excelHolds(value: number | "", operator: (typeof OPERATORS)[number], a: number, b: number): boolean {
  const n = value === "" ? 0 : value;
  const inside = n >= Math.min(a, b) && n <= Math.max(a, b);
  const answers: Record<(typeof OPERATORS)[number], boolean> = {
    ">": n > a,
    ">=": n >= a,
    "<": n < a,
    "<=": n <= a,
    "=": n === a,
    "<>": n !== a,
    between: inside,
    notBetween: !inside,
  };
  return answers[operator];
}

describe(`generated cell-value rules: the engine's answer is Excel's comparison (seed ${seed})`, () => {
  it("for numbers and blanks, every operator", () => {
    const random = seededRandom(seed);
    Array.from({ length: CASES }).forEach(() => {
      const values = Array.from({ length: 1 + Math.floor(random() * 6) }, (): number | "" => (random() < 0.2 ? "" : Math.floor(random() * 11) - 5));
      const [operator, a, b] = [pick(random, OPERATORS), Math.floor(random() * 11) - 5, Math.floor(random() * 11) - 5];
      const sheet: SheetData = { name: "S", data: values.map((v) => [{ v }]) };
      const found = holding([sheet], 0, { range: `A1:A${values.length}`, type: "cellValue", operator, value: a, value2: b });
      const expected = values.flatMap((value, row) => (excelHolds(value, operator, a, b) ? [`${row},0`] : []));
      assert.deepEqual(found, expected, `seed ${seed}: ${JSON.stringify(values)} ${operator} ${a} ${b}`);
    });
  });
});
