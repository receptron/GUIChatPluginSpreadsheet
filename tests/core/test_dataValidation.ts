import { describe, it } from "node:test";
import assert from "node:assert/strict";
import "../../src/engine/functions/index.js";
import { calculateSheet, type SheetData, type SpreadsheetCell } from "../../src/engine/index.js";
import {
  readSource,
  readValidations,
  validationAt,
  VALIDATION_OPERATORS,
  VALIDATION_TYPES,
  type DataValidation,
  type ListItem,
  type ValidationOperator,
} from "../../src/core/dataValidation.js";
import { VALIDATIONS_SCHEMA } from "../../src/core/validationSchema.js";
import { validationFormula } from "../../src/core/validationFormula.js";
import { acceptsCell, brokenCells, withCell } from "../../src/core/validationTests.js";
import { listChoices } from "../../src/core/validationChoices.js";
import { extentOf } from "../../src/core/conditionalLooks.js";
import { isSpreadsheetErrorValue } from "../../src/engine/spreadsheet-errors.js";
import type { SheetCalculation } from "../../src/core/ruleTests.js";
import { pick, seededRandom, type Random } from "../engine/seededRandom.js";

const calculate: SheetCalculation = (sheet, all) => calculateSheet(sheet, all, { skipFormatting: true }).data;

/** The one rule `raw` reads as, failing the test when it does not read. */
function ruleOf(raw: unknown, rows = 20): DataValidation {
  const { validations, problems } = readValidations([raw], rows);
  assert.deepEqual(problems, []);
  const rule = validations[0];
  if (!rule) throw new Error("no rule read");
  return rule;
}

/** The rows of column A that break `raw` over `cells`, 1-based. */
function brokenRows(raw: unknown, cells: SpreadsheetCell[], others: SheetData[] = []): number[] {
  const sheet: SheetData = { name: "S", data: cells.map((cell) => [cell]) };
  const sheets = [sheet, ...others];
  const from = { sheetName: "S", sheets, extent: extentOf(calculate(sheet, sheets)) };
  return brokenCells([ruleOf(raw, cells.length)], from, calculate).map(({ row }) => row + 1);
}

describe("readValidations", () => {
  it("reads every rule type with its defaults", () => {
    assert.deepEqual(ruleOf({ range: "B2:B5", type: "list", values: ["Low", 2] }), {
      type: "list",
      values: ["Low", 2],
      number: 1,
      range: "B2:B5",
      area: { top: 1, left: 1, bottom: 4, right: 1 },
      reject: true,
      allowBlank: true,
    });
    assert.equal(ruleOf({ range: "B2", type: "list", source: "=Lists!$A$1:$A$3" }).type, "list");
    assert.deepEqual(ruleOf({ range: "C1", type: "checkbox", message: "Tick to include", reject: false }).message, "Tick to include");
    const bounded = ruleOf({ range: "D1:D3", type: "decimal", value: 0, value2: "=$E$1", error: "A rate from 0 to 1" });
    assert.ok(bounded.type === "decimal" && bounded.operator === "between" && bounded.value2 === "=$E$1");
    assert.equal(ruleOf({ range: "E1", type: "textLength", operator: "<=", value: 10, allowBlank: false }).allowBlank, false);
    const custom = ruleOf({ range: "F2:F9", type: "custom", formula: "F2<=G2" });
    assert.ok(custom.type === "custom" && custom.formula === "=F2<=G2");
    assert.deepEqual(ruleOf({ range: "B:B", type: "checkbox" }, 7).area, { top: 0, left: 1, bottom: 6, right: 1 });
  });

  it("names each rule it leaves out and keeps the rest", () => {
    const { validations, problems } = readValidations(
      [
        "B2",
        { range: "S!B2", type: "checkbox" },
        { range: "B2", type: "dropdown" },
        { range: "B2", type: "list" },
        { range: "B2", type: "list", values: ["a"], source: "A1:A2" },
        { range: "B2", type: "list", values: [] },
        { range: "B2", type: "list", values: ["a", null] },
        { range: "B2", type: "list", source: "not a range" },
        { range: "B2", type: "wholeNumber", operator: "~", value: 1 },
        { range: "B2", type: "wholeNumber", value: "ten", value2: 2 },
        { range: "B2", type: "decimal", operator: "between", value: 1 },
        { range: "B2", type: "custom", formula: "=" },
        { range: "B2", type: "checkbox", message: 5 },
        { range: "B2", type: "checkbox", reject: "yes" },
        { range: "B2", type: "checkbox", allowBlank: 0 },
        { range: "A1:B3", type: "checkbox" },
        { range: "B2:B4", type: "checkbox" },
      ],
      10,
    );
    assert.deepEqual(
      validations.map((rule) => rule.range),
      ["A1:B3"],
    );
    assert.deepEqual(problems, [
      "rule 1: is not an object such as {range, type}",
      'rule 2: range "S!B2" is not a range on this sheet such as B2:B20',
      'rule 3: type "dropdown" is not one of list, checkbox, wholeNumber, decimal, date, textLength, custom',
      "rule 4: a list takes values or source, not both or neither",
      "rule 5: a list takes values or source, not both or neither",
      "rule 6: values [] is not a list of texts and numbers",
      'rule 7: values ["a",null] is not a list of texts and numbers',
      'rule 8: source "not a range" is not a range such as =$F$2:$F$5',
      'rule 9: operator "~" is not one of between, notBetween, =, <>, >, >=, <, <=',
      'rule 10: value "ten" is no number or formula',
      "rule 11: between needs a value2 that is a number or formula",
      'rule 12: formula "=" is not a formula',
      "rule 13: message 5 is not text",
      'rule 14: reject "yes" is not true or false',
      "rule 15: allowBlank 0 is not true or false",
      "rule 17: range B2:B4 overlaps rule 16's; a cell takes one rule, as in Excel",
    ]);
  });

  it("takes a default only for a key not written: a null operator, switch or text is named", () => {
    const { validations, problems } = readValidations(
      [
        { range: "B2", type: "decimal", operator: null, value: 1, value2: 2 },
        { range: "B3", type: "checkbox", reject: null },
        { range: "B4", type: "checkbox", allowBlank: null },
        { range: "B5", type: "checkbox", message: null },
        { range: "B6", type: "decimal", value: 1, value2: 2 },
      ],
      10,
    );
    assert.deepEqual(problems, [
      "rule 1: operator null is not one of between, notBetween, =, <>, >, >=, <, <=",
      "rule 2: reject null is not true or false",
      "rule 3: allowBlank null is not true or false",
      "rule 4: message null is not text",
    ]);
    assert.deepEqual(
      validations.map((rule) => [rule.range, rule.reject, rule.allowBlank, "operator" in rule ? rule.operator : null]),
      [["B6", true, true, "between"]],
    );
  });

  it("reads the types and operators the tool schema offers, and no others", () => {
    assert.deepEqual(VALIDATIONS_SCHEMA.items.properties.type.enum, [...VALIDATION_TYPES]);
    assert.deepEqual(VALIDATIONS_SCHEMA.items.properties.operator.enum, [...VALIDATION_OPERATORS]);
  });

  it("names a list that is not one, and reads none from nothing", () => {
    assert.deepEqual(readValidations({ range: "A1" }, 1).problems, ['validations must be a list, not {"range":"A1"}']);
    assert.deepEqual(readValidations(undefined, 1), { validations: [], problems: [] });
  });

  it("reads a list source with or without =, on another sheet, and nothing else", () => {
    assert.equal(readSource("=$F$2:$F$5"), "$F$2:$F$5");
    assert.equal(readSource(" Lists!A1:A9 "), "Lists!A1:A9");
    assert.equal(readSource("'My list'!B2:B4"), "'My list'!B2:B4");
    [5, "", "=", "SUM(A1:A2)", "A0:A2"].forEach((raw) => assert.equal(readSource(raw), null, JSON.stringify(raw)));
  });

  it("finds the rule over a cell", () => {
    const { validations } = readValidations(
      [
        { range: "A1:A3", type: "checkbox" },
        { range: "C2", type: "decimal", value: 0, value2: 1 },
      ],
      5,
    );
    assert.equal(validationAt(validations, 2, 0)?.type, "checkbox");
    assert.equal(validationAt(validations, 1, 2)?.type, "decimal");
    assert.equal(validationAt(validations, 1, 1), undefined);
  });
});

const GARBAGE: readonly unknown[] = [null, 0, -1, 1.5, true, "", "x", "=", "B2", "A1:B2", [], {}, ["a"], { type: "min" }];
const garbage = (random: Random): unknown => (random() < 0.1 ? undefined : pick(random, GARBAGE));
const FIELDS = ["range", "type", "values", "source", "operator", "value", "value2", "formula", "message", "error", "reject", "allowBlank"] as const;
const GOOD: Readonly<Record<(typeof FIELDS)[number], readonly unknown[]>> = {
  range: ["A1", "B2:B9", "C:C", "D3:E4"],
  type: ["list", "checkbox", "wholeNumber", "decimal", "date", "textLength", "custom"],
  values: [
    ["Low", "High"],
    [1, 2, 3],
  ],
  source: ["=$H$1:$H$3", "Lists!A1:A4"],
  operator: ["between", "notBetween", "=", "<>", ">", ">=", "<", "<="],
  value: [0, 5, "=$G$1"],
  value2: [10, "=$G$2"],
  formula: ["=A1>0", "ISNUMBER(A1)"],
  message: ["Pick one"],
  error: ["No"],
  reject: [true, false],
  allowBlank: [true, false],
};

function generatedRule(random: Random): unknown {
  if (random() < 0.05) return garbage(random);
  const rule: Record<string, unknown> = {};
  FIELDS.forEach((field) => {
    const roll = random();
    if (roll < 0.4) rule[field] = pick(random, GOOD[field]);
    else if (roll < 0.5) rule[field] = garbage(random);
  });
  return rule;
}

describe("readValidations over generated rules", () => {
  it("never throws, keeps rules that do not overlap, and keeps or names every rule", () => {
    const seed = Number(process.env["SEED"] ?? Date.now() % 100_000);
    console.log(`readValidations generated seed ${seed}`);
    const random = seededRandom(seed);
    Array.from({ length: 300 }, () => Array.from({ length: Math.floor(random() * 6) }, () => generatedRule(random))).forEach((rules) => {
      const { validations, problems } = readValidations(rules, 1 + Math.floor(random() * 20));
      assert.equal(validations.length + problems.length, rules.length, `seed ${seed}: ${JSON.stringify(rules)}`);
      validations.forEach((rule, index) =>
        validations.slice(index + 1).forEach((other) => {
          const apart =
            rule.area.bottom < other.area.top || other.area.bottom < rule.area.top || rule.area.right < other.area.left || other.area.right < rule.area.left;
          assert.ok(apart, `seed ${seed}: ${rule.range} and ${other.range} overlap`);
        }),
      );
    });
  });
});

describe("validationFormula", () => {
  it("writes each rule's test for its top-left cell, a blank passing when allowed", () => {
    assert.equal(validationFormula(ruleOf({ range: "B2", type: "list", values: ['Say "hi"', 3] }), "B2"), '=IF(ISBLANK(B2),TRUE,OR(B2={"Say ""hi""",3}))');
    assert.equal(validationFormula(ruleOf({ range: "B2", type: "checkbox", allowBlank: false }), "B2"), "=IF(ISBLANK(B2),FALSE,ISLOGICAL(B2))");
    assert.equal(
      validationFormula(ruleOf({ range: "B2", type: "wholeNumber", operator: "notBetween", value: 1, value2: "=$C$1", allowBlank: false }), "B2"),
      "=IF(ISBLANK(B2),FALSE,IF(ISNUMBER(B2),AND(B2=INT(B2),OR(B2<1,B2>($C$1))),FALSE))",
    );
    assert.equal(
      validationFormula(ruleOf({ range: "B2", type: "textLength", operator: "<", value: 4, allowBlank: false }), "B2"),
      "=IF(ISBLANK(B2),FALSE,LEN(B2)<4)",
    );
    assert.equal(validationFormula(ruleOf({ range: "B2", type: "custom", formula: "=B2>A2", allowBlank: false }), "B2"), "=B2>A2");
  });
});

describe("brokenCells: each rule type on the engine", () => {
  const cells: SpreadsheetCell[] = [{ v: "low" }, { v: "Mid" }, { v: 3 }, { v: true }, { v: "" }, { v: "=1/0" }, { v: "L*" }, { v: 2.5 }];

  it("a list ignores case and wildcards, and refuses errors", () => {
    assert.deepEqual(brokenRows({ range: "A1:A8", type: "list", values: ["Low", "High", 3] }, cells), [2, 4, 6, 7, 8]);
  });

  it("a list reads its source, on another sheet too", () => {
    const lists: SheetData = { name: "Lists", data: [[{ v: "LOW" }], [{ v: "mid" }]] };
    assert.deepEqual(brokenRows({ range: "A1:A8", type: "list", source: "=Lists!$A$1:$A$2" }, cells, [lists]), [3, 4, 6, 7, 8]);
  });

  it("a blank or an error in a list's source is no choice, though a blank equals 0 and the value an error", () => {
    const lists: SheetData = { name: "Lists", data: [[], [{ v: "=1/0" }], [{ v: "x" }]] };
    const typed: SpreadsheetCell[] = [{ v: 0 }, { v: "x" }, { v: "y" }, { v: "=1/0" }, { v: "X" }];
    assert.deepEqual(brokenRows({ range: "A1:A5", type: "list", source: "Lists!$A$1:$A$3" }, typed, [lists]), [1, 3, 4]);
    const withZero: SheetData = { name: "Lists", data: [[], [{ v: 0 }]] };
    assert.deepEqual(brokenRows({ range: "A1:A5", type: "list", source: "Lists!$A$1:$A$2" }, typed, [withZero]), [2, 3, 4, 5]);
  });

  it("a checkbox takes only TRUE and FALSE", () => {
    assert.deepEqual(brokenRows({ range: "A1:A8", type: "checkbox" }, cells), [1, 2, 3, 6, 7, 8]);
  });

  it("a whole number, a text length and a custom formula", () => {
    assert.deepEqual(brokenRows({ range: "A1:A8", type: "wholeNumber", value: 1, value2: 5 }, cells), [1, 2, 4, 6, 7, 8]);
    assert.deepEqual(brokenRows({ range: "A1:A8", type: "textLength", operator: "<=", value: 3 }, cells), [4, 6]);
    assert.deepEqual(brokenRows({ range: "A1:A8", type: "custom", formula: "=ISTEXT(A1)" }, cells), [3, 4, 6, 8]);
  });

  it('a blank breaks a rule that does not allow blanks, though a blank equals 0 and "" in a comparison', () => {
    assert.deepEqual(brokenRows({ range: "A1:A2", type: "checkbox", allowBlank: false }, [{ v: true }, { v: "" }]), [2]);
    assert.deepEqual(brokenRows({ range: "A1:A2", type: "list", values: [0, 1], allowBlank: false }, [{ v: 0 }, { v: "" }]), [2]);
    assert.deepEqual(brokenRows({ range: "A1:A2", type: "textLength", operator: "<", value: 3, allowBlank: false }, [{ v: "ab" }, { v: "" }]), [2]);
    assert.deepEqual(brokenRows({ range: "A1:A2", type: "custom", formula: "=LEN(A1)<3", allowBlank: false }, [{ v: "abc" }, { v: "" }]), [1]);
  });

  it("moves a custom formula's relative references per cell, as Excel does", () => {
    const sheet: SheetData = {
      name: "S",
      data: [
        [{ v: 1 }, { v: 5 }],
        [{ v: 9 }, { v: 5 }],
      ],
    };
    const from = { sheetName: "S", sheets: [sheet], extent: { rows: 2, cols: 2 } };
    const rule = ruleOf({ range: "A1:A2", type: "custom", formula: "=A1<=$B1" });
    assert.deepEqual(brokenCells([rule], from, calculate), [{ row: 1, col: 0, rule: 0 }]);
  });
});

describe("acceptsCell", () => {
  const sheet: SheetData = { name: "S", data: [[{ v: "Rate" }, { v: 0.5 }, { v: 2 }]] };
  const from = { sheetName: "S", sheets: [sheet], extent: { rows: 1, cols: 3 } };

  it("answers for the value as written there, with the rest of the workbook as it is", () => {
    const rule = ruleOf({ range: "B1", type: "decimal", value: 0, value2: "=$C$1" });
    assert.equal(acceptsCell(rule, { row: 0, col: 1 }, { v: 1.5 }, from, calculate), true);
    assert.equal(acceptsCell(rule, { row: 0, col: 1 }, { v: 3 }, from, calculate), false);
    assert.equal(acceptsCell(rule, { row: 0, col: 1 }, { v: "=C1/4" }, from, calculate), true);
    assert.equal(acceptsCell(rule, { row: 0, col: 1 }, { v: "high" }, from, calculate), false);
  });

  it("writes a cell past the sheet's data without moving the rest", () => {
    const grown = withCell([sheet], "S", 2, 4, { v: 7 });
    assert.equal(grown[0]?.data.length, 3);
    assert.deepEqual(grown[0]?.data[2]?.[4], { v: 7 });
    assert.deepEqual(sheet.data.length, 1);
  });
});

const TOP_LEFT = { row: 0, col: 0 };

describe("listChoices", () => {
  it("gives a list's values once each, or its source's values without blanks or errors", () => {
    const sheets: SheetData[] = [
      { name: "S", data: [[{ v: "x" }]] },
      { name: "Lists", data: [[{ v: "Low" }], [{ v: "low" }], [{ v: "" }], [{ v: 3 }], [{ v: "=1/0" }], [{ v: '=UPPER("mid")' }]] },
    ];
    const from = { sheetName: "S", sheets, extent: { rows: 1, cols: 1 } };
    assert.deepEqual(listChoices(ruleOf({ range: "A1", type: "list", values: ["a", "A", 2, 2] }), TOP_LEFT, from, calculate), ["a", 2]);
    assert.deepEqual(listChoices(ruleOf({ range: "A1", type: "list", source: "Lists!A1:A6" }), TOP_LEFT, from, calculate), ["Low", 3, "MID"]);
    assert.deepEqual(listChoices(ruleOf({ range: "A1", type: "checkbox" }), TOP_LEFT, from, calculate), []);
  });

  it("reads a relative source for the cell asked about, as the rule checks that cell", () => {
    const sheets: SheetData[] = [
      { name: "S", data: [[{ v: "x" }], [{ v: "c" }]] },
      {
        name: "Lists",
        data: [
          [{ v: "a" }, { v: "b" }],
          [{ v: "c" }, { v: "d" }],
        ],
      },
    ];
    const from = { sheetName: "S", sheets, extent: { rows: 2, cols: 1 } };
    const rule = ruleOf({ range: "A1:A2", type: "list", source: "Lists!A1:B1" });
    assert.deepEqual(listChoices(rule, TOP_LEFT, from, calculate), ["a", "b"]);
    assert.deepEqual(listChoices(rule, { row: 1, col: 0 }, from, calculate), ["c", "d"]);
    assert.deepEqual(brokenCells([rule], from, calculate), [{ row: 0, col: 0, rule: 0 }]);
  });
});

const VALUES: readonly SpreadsheetCell[] = [
  ...Array.from({ length: 16 }, (_, index) => ({ v: index - 3 })),
  { v: 2.5 },
  { v: -0.5 },
  { v: "Low" },
  { v: "low" },
  { v: "HIGH" },
  { v: "x" },
  { v: "a longer text" },
  { v: "#tag" },
  { v: true },
  { v: false },
  { v: "=1/0" },
  { v: "" },
];
const OPERATORS: readonly ValidationOperator[] = ["between", "notBetween", "=", "<>", ">", ">=", "<", "<="];

/** Whether `x` stands to the rule's bounds as its operator says, between including both ends. */
function compares(rule: DataValidation, x: number): boolean {
  if (!("operator" in rule)) return false;
  const [low, high] = [Number(rule.value), Number(rule.value2 ?? rule.value)];
  const answers: Record<ValidationOperator, boolean> = {
    between: x >= low && x <= high,
    notBetween: x < low || x > high,
    "=": x === low,
    "<>": x !== low,
    ">": x > low,
    ">=": x >= low,
    "<": x < low,
    "<=": x <= low,
  };
  return answers[rule.operator];
}

/** The length LEN gives a value: a logical counts as the text TRUE or FALSE. */
const lengthOf = (value: string | number | boolean): number => (typeof value === "boolean" ? String(value).toUpperCase() : String(value)).length;

/** Whether a list item is `value`: numbers exactly, texts without regard to case. */
const listMatches = (items: readonly ListItem[], value: string | number | boolean): boolean =>
  items.some((item) => (typeof item === "number" ? value === item : typeof value === "string" && value.toLowerCase() === item.toLowerCase()));

/** The rule's answer for `value` worked out directly from its definition, as Excel describes it; `sourceItems` are its source's choices. */
function directAnswer(rule: DataValidation, value: unknown, sourceItems: readonly ListItem[]): boolean {
  if (value === "" || value === null || value === undefined) return rule.allowBlank;
  if (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean") return false;
  if (isSpreadsheetErrorValue(value)) return false;
  if (rule.type === "list") return listMatches("values" in rule ? rule.values : sourceItems, value);
  if (rule.type === "checkbox") return typeof value === "boolean";
  if (rule.type === "wholeNumber") return typeof value === "number" && Number.isInteger(value) && compares(rule, value);
  if (rule.type === "decimal" || rule.type === "date") return typeof value === "number" && compares(rule, value);
  return rule.type === "textLength" && compares(rule, lengthOf(value));
}

const SOURCE_ROWS = 4;
const SOURCE_CELLS: readonly SpreadsheetCell[] = [{ v: "Low" }, { v: "x" }, { v: 0 }, { v: 2.5 }, { v: "" }, { v: "=1/0" }];
const isListItem = (value: unknown): value is ListItem =>
  (typeof value === "number" || typeof value === "string") && value !== "" && !isSpreadsheetErrorValue(value);

function generatedTypedRule(random: Random): Record<string, unknown> {
  const type = pick(random, ["list", "checkbox", "wholeNumber", "decimal", "date", "textLength"] as const);
  const base = { range: "A1:A40", type, allowBlank: random() < 0.7 };
  if (type === "list" && random() < 0.5) return { ...base, source: `Lists!$A$1:$A$${SOURCE_ROWS}` };
  if (type === "list") return { ...base, values: Array.from({ length: 1 + Math.floor(random() * 4) }, () => pick(random, ["Low", "high", "X", 0, 2, 7, 2.5])) };
  if (type === "checkbox") return base;
  const [value, value2] = [Math.floor(random() * 12) - 3, Math.floor(random() * 12) - 3];
  return { ...base, operator: pick(random, OPERATORS), value: Math.min(value, value2), value2: Math.max(value, value2) };
}

describe("brokenCells over generated values and rules", () => {
  it("refuses exactly what a direct evaluation of the rule refuses", () => {
    const seed = Number(process.env["SEED"] ?? Date.now() % 100_000);
    console.log(`validation answers generated seed ${seed}`);
    const random = seededRandom(seed);
    Array.from({ length: 40 }, () => {
      const raw = generatedTypedRule(random);
      const cells = Array.from({ length: 40 }, () => pick(random, VALUES));
      const sheet: SheetData = { name: "S", data: cells.map((cell) => [cell]) };
      const lists: SheetData = { name: "Lists", data: Array.from({ length: SOURCE_ROWS }, () => [pick(random, SOURCE_CELLS)]) };
      const values = calculate(sheet, [sheet, lists]);
      const sourceItems = calculate(lists, [sheet, lists])
        .map((row) => row[0])
        .filter(isListItem);
      const rule = ruleOf(raw, cells.length);
      const expected = values.flatMap((row, index) => (directAnswer(rule, row[0], sourceItems) ? [] : [index + 1]));
      const context = `seed ${seed}: ${JSON.stringify(raw)} with source ${JSON.stringify(sourceItems)} over ${JSON.stringify(values.map((row) => row[0]))}`;
      assert.deepEqual(brokenRows(raw, cells, [lists]), expected, context);
    });
  });
});
