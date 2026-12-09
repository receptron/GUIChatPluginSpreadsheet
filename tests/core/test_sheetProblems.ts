// A tool call's sheets are taken only in the shapes the View can show, and the
// reply says what is wrong with any other. Rerun with SHEET_PROBLEM_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { ToolContext } from "gui-chat-protocol";
import { sheetProblem } from "../../src/core/sheetProblems.js";
import { isSheet } from "../../src/core/sheetGuards.js";
import { executeSpreadsheet } from "../../src/core/plugin.js";
import type { SpreadsheetArgs } from "../../src/core/types.js";
import { pick, seededRandom, type Random } from "../engine/seededRandom.js";

/** `items` with a hole at `index`: a sparse array, as only a JavaScript caller can send. */
const withHoleAt = (items: unknown[], index: number): unknown[] => {
  const holed = [...items];
  delete holed[index];
  return holed;
};

describe("sheetProblem accepts", () => {
  const accepted: [string, unknown][] = [
    ["cells of every stored form", { name: "S", data: [[{ v: 1 }, { v: "=A1+1", f: "0.0" }, {}, { v: null }, "bare", 2, true, null]] }],
    ["an empty row", { name: "S", data: [[{ v: 1 }], [], [{ v: 2 }]] }],
    ["extra keys on a sheet", { name: "S", data: [[1]], functions: [] }],
    ["a hole in a row, which JSON saves as a null cell", { name: "S", data: [withHoleAt([1, 0, 2], 1)] }],
  ];
  accepted.forEach(([label, sheet]) => it(label, () => assert.equal(sheetProblem(sheet, 0), null)));
});

describe("sheetProblem names", () => {
  const rejected: [string, unknown, string][] = [
    ["a null row", { name: "S", data: [[1], null, [2]] }, 'sheet "S": row 2 is null, not an array of cells (write an empty row as [])'],
    ["a text row", { name: "S", data: [[1], "x"] }, 'sheet "S": row 2 is string "x", not an array of cells (write an empty row as [])'],
    ["a first row null", { name: "S", data: [null, [1, "=A2"]] }, 'sheet "S": row 1 is null, not an array of cells (write an empty row as [])'],
    ["a flat list of values", { name: "S", data: [1, 2, 3] }, 'sheet "S": row 1 is number 1, not an array of cells (write an empty row as [])'],
    ["a flat list of cells", { name: "S", data: [{ v: 1 }, { v: 2 }] }, 'sheet "S": row 1 is an object, not an array of cells (write an empty row as [])'],
    ["text data", { name: "S", data: "abc" }, 'sheet "S": data is string "abc", not an array of rows'],
    ["missing data", { name: "S" }, 'sheet "S": data is missing, not an array of rows'],
    ["no rows", { name: "S", data: [] }, 'sheet "S": data has no rows'],
    ["a null sheet", null, "sheet 2 is null, not { name, data }"],
    ["an array sheet", [[1]], "sheet 2 is an array, not { name, data }"],
    ["no name", { data: [[1]] }, "sheet 2 has no name"],
    ["an empty name", { name: "", data: [[1]] }, "sheet 2 has no name"],
    ["a numeric name", { name: 3, data: [[1]] }, "sheet 2 has no name"],
    ["a nested cell value", { name: "S", data: [[1, { v: { x: 1 } }]] }, 'sheet "S": cell B1 is an object, not { v: value }, a value or null'],
    ["an array cell", { name: "S", data: [[1], [2, 3, [4]]] }, 'sheet "S": cell C2 is an array, not { v: value }, a value or null'],
    ["a numeric format", { name: "S", data: [[{ v: 1, f: 2 }]] }, 'sheet "S": cell A1 is an object, not { v: value }, a value or null'],
    [
      "a hole in data, which JSON saves as a null row",
      { name: "S", data: withHoleAt([[1], [], [2]], 1) },
      'sheet "S": row 2 is null, not an array of cells (write an empty row as [])',
    ],
    ["a function cell", { name: "S", data: [[() => 1]] }, 'sheet "S": cell A1 is a function, not { v: value }, a value or null'],
    ["a symbol row", { name: "S", data: [Symbol("x")] }, 'sheet "S": row 1 is a symbol, not an array of cells (write an empty row as [])'],
    ["a bigint sheet", BigInt(1), "sheet 2 is a bigint, not { name, data }"],
    ["a NaN row", { name: "S", data: [Number.NaN] }, 'sheet "S": row 1 is number NaN, not an array of cells (write an empty row as [])'],
    [
      "a long text row",
      { name: "S", data: ["x".repeat(100)] },
      `sheet "S": row 1 is string "${"x".repeat(59)}… [42 more characters], not an array of cells (write an empty row as [])`,
    ],
  ];
  rejected.forEach(([label, sheet, expected]) => it(label, () => assert.equal(sheetProblem(sheet, 1), expected)));
});

const baseSeed = Number(process.env["SHEET_PROBLEM_SEED"] ?? Date.now() % 1_000_000);
const GENERATED_SHEETS = 3000;
const MAX_ROWS = 3;
const MAX_CELLS = 3;

const anyValue = (random: Random): unknown =>
  pick(random, [null, 0, 1, "", "x", "=A1", true, {}, [], { v: 1 }, { v: null }, { v: [1] }, { f: "0" }, { f: 1 }, { v: "a", f: "0" }]);

const generatedRow = (random: Random): unknown =>
  random() < 0.2
    ? anyValue(random)
    : withHole(
        random,
        Array.from({ length: Math.floor(random() * MAX_CELLS) }, () => anyValue(random)),
      );

const generatedSheet = (random: Random): unknown => {
  const data =
    random() < 0.1
      ? anyValue(random)
      : withHole(
          random,
          Array.from({ length: Math.floor(random() * MAX_ROWS) }, () => generatedRow(random)),
        );
  if (random() < 0.1) return anyValue(random);
  const sheet = random() < 0.1 ? { name: "S" } : { name: "S", data };
  return random() < 0.2 ? { ...sheet, name: pick(random, ["", 1, null]) } : sheet;
};

const HOLE_SHARE = 0.1;

const withHole = (random: Random, cells: unknown[]): unknown[] => {
  if (cells.length === 0 || random() >= HOLE_SHARE) return cells;
  const holed = [...cells];
  delete holed[Math.floor(random() * holed.length)];
  return holed;
};

const hasRows = (sheet: unknown): boolean => isSheet(sheet) && sheet.name !== "" && sheet.data.length > 0;

describe(`sheetProblem passes exactly the sheets the View can show, with a row and a name (seed ${baseSeed})`, () => {
  it("for generated sheets", () => {
    const random = seededRandom(baseSeed);
    Array.from({ length: GENERATED_SHEETS }, () => generatedSheet(random)).forEach((sheet) => {
      assert.equal(sheetProblem(sheet, 0) === null, hasRows(sheet), `seed ${baseSeed}: ${JSON.stringify(sheet)}`);
    });
  });
});

describe(`a sheet passes exactly when the JSON it is saved as passes (seed ${baseSeed})`, () => {
  it("for generated sheets, holes included", () => {
    const random = seededRandom(baseSeed);
    Array.from({ length: GENERATED_SHEETS }, () => generatedSheet(random)).forEach((sheet) => {
      const saved: unknown = JSON.parse(JSON.stringify(sheet) ?? "null");
      assert.equal(sheetProblem(sheet, 0) === null, sheetProblem(saved, 0) === null, `seed ${baseSeed}: ${JSON.stringify(sheet)}`);
      assert.equal(isSheet(sheet), isSheet(saved), `seed ${baseSeed}: ${JSON.stringify(sheet)}`);
    });
  });
});

describe("a tool call with a sheet the View cannot show", () => {
  const context: ToolContext = {};
  const call = (sheetsJson: string): Promise<unknown> => {
    const args: SpreadsheetArgs = { title: "t", sheets: JSON.parse(sheetsJson) };
    return executeSpreadsheet(context, args);
  };

  it("is refused with the sheet and row named, not a TypeError", async () => {
    await assert.rejects(call('[{"name":"S","data":[[1],null,["=A1+1"]]}]'), /^Error: Invalid sheets: sheet "S": row 2 is null/);
    await assert.rejects(call('[{"name":"S","data":[null,[1,"=A2"]]}]'), /row 1 is null/);
    await assert.rejects(call("[null]"), /sheet 1 is null/);
  });

  it("names a hole in the list of sheets", async () => {
    const sheets: SpreadsheetArgs["sheets"] = [];
    sheets[1] = { name: "S", data: [[1]] };
    await assert.rejects(executeSpreadsheet(context, { title: "t", sheets }), /sheet 1 is null/);
  });

  it("names every sheet that has a problem", async () => {
    await assert.rejects(
      call('[{"name":"A","data":"x"},{"name":"B","data":[[1]]},{"name":"C","data":[3]}]'),
      /sheet "A": data is string "x".*; sheet "C": row 1 is number 3/,
    );
  });

  it("still creates a well-formed workbook", async () => {
    const reply = await executeSpreadsheet(context, { title: "t", sheets: [{ name: "S", data: [[{ v: 1 }, null, "x"], []] }] });
    assert.match(reply.message ?? "", /^Created spreadsheet: t/);
  });
});
