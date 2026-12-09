// Sheets added, renamed, deleted and reordered from the tab bar (#1105). The generated checks hold a
// rename to Excel's promise that every formula keeps its value, and a delete to `#REF!` exactly where a
// formula read the deleted sheet. Rerun with SHEET_EDIT_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { newSheetName, withSheetAdded, withSheetDeleted, withSheetMoved, withSheetRenamed } from "../../src/core/sheetEdit.ts";
import { calculatedWorkbook } from "../../src/core/workbookCells.ts";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.ts";
import { isSpreadsheetErrorValue } from "../../src/engine/spreadsheet-errors.ts";
import type { SpreadsheetSheet, StorableCell } from "../../src/core/types.ts";
import { sheet } from "./writtenSheet.ts";
import { pick, seededRandom, type Random } from "../engine/seededRandom.ts";

const sheetsOrProblem = (result: SpreadsheetSheet[] | string): SpreadsheetSheet[] => {
  if (typeof result === "string") throw new Error(result);
  return result;
};

const valuesOf = (sheets: SpreadsheetSheet[]): unknown[][][] => calculatedWorkbook(sheets, NO_CUSTOM_FUNCTIONS).calculated;

describe("newSheetName and withSheetAdded", () => {
  it("names a new sheet with the first free Sheet<n>, compared without case", () => {
    assert.equal(newSheetName([]), "Sheet1");
    assert.equal(newSheetName(["Sheet1", "sheet2"]), "Sheet3");
    assert.equal(newSheetName(["Data", "Sheet2"]), "Sheet1");
  });

  it("inserts an empty sheet after the given one", () => {
    const added = withSheetAdded([sheet("A", [[1]]), sheet("B", [[2]])], 0);
    assert.deepEqual(
      added.sheets.map((each) => each.name),
      ["A", "Sheet1", "B"],
    );
    assert.equal(added.index, 1);
    assert.deepEqual(added.sheets[1]?.data, []);
  });
});

describe("withSheetRenamed", () => {
  it("renames the sheet and every formula naming it, keeping formats and styles", () => {
    const sheets: SpreadsheetSheet[] = [sheet("Data", [[5]]), { name: "Sum", data: [[{ v: "=Data!A1*2", f: "0.0", s: { bold: true } }]] }];
    const renamed = sheetsOrProblem(withSheetRenamed(sheets, 0, "Q1 data"));
    assert.equal(renamed[0]?.name, "Q1 data");
    assert.deepEqual(renamed[1]?.data[0]?.[0], { v: "='Q1 data'!A1*2", f: "0.0", s: { bold: true } });
  });

  it("refuses a name Excel does not allow or another sheet already has", () => {
    const sheets = [sheet("Data", [[1]]), sheet("Sum", [[2]])];
    assert.equal(withSheetRenamed(sheets, 0, "a/b"), '"a/b" holds /');
    assert.equal(withSheetRenamed(sheets, 0, ""), '"" is blank');
    assert.match(String(withSheetRenamed(sheets, 0, "SUM")), /already the name of a sheet/);
    assert.equal(withSheetRenamed(sheets, 5, "X"), "there is no such sheet");
  });

  it("allows a change of case only, and the same name", () => {
    const sheets = [sheet("Data", [[1]]), sheet("Sum", [["=data!A1"]])];
    assert.deepEqual(sheetsOrProblem(withSheetRenamed(sheets, 0, "DATA"))[1]?.data, [[{ v: "=DATA!A1" }]]);
    assert.deepEqual(withSheetRenamed(sheets, 0, "Data"), sheets);
  });
});

describe("conditional formats on a rename or delete", () => {
  const rule = (fields: Record<string, unknown>): Record<string, unknown> => ({ type: "formula", range: "A1:A3", style: { bold: true }, ...fields });
  const book = (): SpreadsheetSheet[] => [
    { name: "Data", data: [[1]], conditionalFormats: [rule({ formula: "A1>0" })] },
    {
      name: "Sums",
      data: [[2]],
      conditionalFormats: [
        rule({ formula: "=Data!A1>0" }),
        rule({ formula: "'Data'!$A$1<A1" }),
        rule({ type: "cellIs", value: "=Data!A1", value2: "Data!A1" }),
        "junk",
      ],
    },
  ];

  it("rewrites every rule formula that names the renamed sheet, `value` text not written with = left alone", () => {
    const renamed = sheetsOrProblem(withSheetRenamed(book(), 0, "My data"));
    assert.deepEqual(renamed[1]?.conditionalFormats, [
      rule({ formula: "='My data'!A1>0" }),
      rule({ formula: "'My data'!$A$1<A1" }),
      rule({ type: "cellIs", value: "='My data'!A1", value2: "Data!A1" }),
      "junk",
    ]);
    assert.deepEqual(renamed[0]?.conditionalFormats, [rule({ formula: "A1>0" })]);
  });

  it("turns a rule formula's reference to the deleted sheet into #REF!", () => {
    const remaining = sheetsOrProblem(withSheetDeleted(book(), 0));
    assert.deepEqual(remaining[0]?.conditionalFormats, [
      rule({ formula: "=#REF!>0" }),
      rule({ formula: "#REF!<A1" }),
      rule({ type: "cellIs", value: "=#REF!", value2: "Data!A1" }),
      "junk",
    ]);
  });
});

describe("withSheetDeleted", () => {
  it("drops the sheet, turns references to it into #REF!, and narrows a 3-D span", () => {
    const sheets = [sheet("Jan", [[1]]), sheet("Feb", [[2]]), sheet("Sum", [["=Jan!A1+1", "=SUM(Jan:Feb!A1)", "=Feb!A1"]])];
    const after = sheetsOrProblem(withSheetDeleted(sheets, 0));
    assert.deepEqual(
      after.map((each) => each.name),
      ["Feb", "Sum"],
    );
    assert.deepEqual(after[1]?.data, [[{ v: "=#REF!+1" }, { v: "=SUM(Feb!A1)" }, { v: "=Feb!A1" }]]);
    const values = valuesOf(after)[1]?.[0] ?? [];
    assert.ok(isSpreadsheetErrorValue(values[0]));
    assert.deepEqual(values.slice(1), [2, 2]);
  });

  it("keeps the last sheet, and carries a deleted sheet's functions to the sheet before it", () => {
    assert.equal(withSheetDeleted([sheet("Only", [[1]])], 0), "a workbook keeps at least one sheet");
    const fn = { name: "TWICE", params: ["x"], body: "return x * 2;" };
    const sheets: SpreadsheetSheet[] = [sheet("A", []), { ...sheet("B", []), functions: [fn] }];
    assert.deepEqual(sheetsOrProblem(withSheetDeleted(sheets, 1))[0]?.functions, [fn]);
    assert.deepEqual(sheetsOrProblem(withSheetDeleted(sheets.toReversed(), 0))[0]?.functions, [fn]);
  });
});

const tableRule = (fields: Record<string, unknown>): Record<string, unknown> => ({ type: "formula", range: "A1", style: { bold: true }, ...fields });
const tabledBook = (): SpreadsheetSheet[] => [
  {
    name: "Report",
    data: [[{ v: "=SUM(Sales[Amount])" }, { v: "=ROWS(Sales)" }, { v: "=Total" }, { v: '="Sales[Amount]"' }, { v: "=SUM(Kept[B])" }]],
    names: [{ name: "Total", refersTo: "=SUM(Sales[Amount])" }],
    conditionalFormats: [tableRule({ formula: "=A1>SUM(Sales[Amount])" })],
    validations: [{ type: "list", range: "B1", source: "Sales[Region]" }],
  },
  {
    ...sheet("Data", [
      ["Region", "Amount"],
      ["East", 10],
      ["West", 20],
    ]),
    tables: [{ name: "Sales", range: "A1:B3" }],
  },
  {
    ...sheet("Side", [
      ["A", "B"],
      [1, 2],
    ]),
    tables: [{ name: "Kept", range: "A1:B2" }],
  },
];
/** The first sheet's first row as calculated, an error shown by its code. */
const shownFirstRow = (sheets: SpreadsheetSheet[]): unknown[] =>
  (valuesOf(sheets)[0]?.[0] ?? []).map((value) => (isSpreadsheetErrorValue(value) ? value.code : value));

describe("deleting a sheet that holds a table (#1217)", () => {
  it("turns every reference to the deleted sheet's tables into #REF!, as Excel does, and they answer #REF!", () => {
    const after = sheetsOrProblem(withSheetDeleted(tabledBook(), 1));
    const report = after[0];
    assert.deepEqual(report?.data[0], [{ v: "=SUM(#REF!)" }, { v: "=ROWS(#REF!)" }, { v: "=Total" }, { v: '="Sales[Amount]"' }, { v: "=SUM(Kept[B])" }]);
    assert.deepEqual(report?.names, [{ name: "Total", refersTo: "=SUM(#REF!)" }]);
    assert.deepEqual(report?.conditionalFormats, [tableRule({ formula: "=A1>SUM(#REF!)" })]);
    assert.deepEqual(report?.validations, [{ type: "list", range: "B1", source: "#REF!" }]);
    assert.deepEqual(shownFirstRow(after), ["#REF!", "#REF!", "#REF!", "Sales[Amount]", 2]);
  });

  it("does not let a table of the same name added later be read in its place", () => {
    const after = sheetsOrProblem(withSheetDeleted(tabledBook(), 1));
    const side = after[1];
    assert.equal(side?.name, "Side");
    const readded = after.with(1, { ...side, name: "Side", data: side?.data ?? [], tables: [{ name: "Sales", range: "A1:B2" }] });
    assert.deepEqual(shownFirstRow(readded).slice(0, 3), ["#REF!", "#REF!", "#REF!"]);
  });

  it("leaves references to tables alone when the deleted sheet holds none, and on a rename", () => {
    const tabled = tabledBook();
    const keptOnDelete = sheetsOrProblem(withSheetDeleted([...tabled.slice(0, 2), sheet("Empty", [])], 2));
    assert.deepEqual(keptOnDelete[0]?.data, tabled[0]?.data);
    const renamed = sheetsOrProblem(withSheetRenamed(tabled, 1, "Raw"));
    assert.deepEqual(renamed[0]?.data, tabled[0]?.data);
    assert.deepEqual(renamed[0]?.names, tabled[0]?.names);
    assert.deepEqual(shownFirstRow(renamed), [30, 2, 30, "Sales[Amount]", 2]);
  });
});

describe("withSheetMoved", () => {
  it("moves a sheet to a new position and leaves formulas alone", () => {
    const sheets = [sheet("A", [["=B!A1"]]), sheet("B", [[1]]), sheet("C", [[2]])];
    assert.deepEqual(
      withSheetMoved(sheets, 0, 2).map((each) => each.name),
      ["B", "C", "A"],
    );
    assert.deepEqual(withSheetMoved(sheets, 0, 2)[2]?.data, [[{ v: "=B!A1" }]]);
    assert.deepEqual(withSheetMoved(sheets, 0, 9), sheets);
  });
});

const NAMES = ["Jan", "Feb", "My data", "A1x", "売上"];
const NEW_NAMES = ["Q 1", "It's", "Totals", "TRUE", "R2C3", "Data.v2", "jan2"];
const SIZE = 3;
const ROUNDS = 40;

const written = (random: Random, name: string): string => (random() < 0.5 ? `'${name.replaceAll("'", "''")}'` : name.includes(" ") ? `'${name}'` : name);

function randomReference(random: Random, names: readonly string[]): string {
  const cell = (): string => `${pick(random, ["A", "B", "C"])}1`;
  const shapes = [
    () => `${written(random, pick(random, names))}!${cell()}`,
    () => `SUM(${written(random, pick(random, names))}!A1:${cell()})`,
    () => `SUM('${pick(random, names)}:${pick(random, names)}'!${cell()})`,
    () => `${Math.floor(random() * 9)}`,
  ];
  return pick(random, shapes)();
}

/** A sheet of numbers and formulas; a formula reads only number cells (row 1), so nothing is circular. */
function randomSheet(random: Random, name: string, names: readonly string[]): SpreadsheetSheet {
  const numbers: StorableCell[] = Array.from({ length: SIZE }, () => Math.floor(random() * 100));
  const formula = (): StorableCell => `=${randomReference(random, names)}+${randomReference(random, names)}`;
  return { name, data: [numbers, ...Array.from({ length: SIZE - 1 }, () => Array.from({ length: SIZE }, formula))] };
}

const randomWorkbook = (random: Random): SpreadsheetSheet[] => NAMES.map((name) => randomSheet(random, name, NAMES));

const THREE_D_SPAN = /'[^']*:[^']*'!/;

const baseSeed = Number(process.env["SHEET_EDIT_SEED"] ?? Date.now() % 1_000_000);

describe(`sheet edits over generated workbooks (seed ${baseSeed})`, () => {
  it("a rename keeps every calculated value", () => {
    const random = seededRandom(baseSeed);
    Array.from({ length: ROUNDS }).forEach(() => {
      const sheets = randomWorkbook(random);
      const [index, to] = [Math.floor(random() * NAMES.length), pick(random, NEW_NAMES)];
      const renamed = sheetsOrProblem(withSheetRenamed(sheets, index, to));
      assert.deepEqual(valuesOf(renamed), valuesOf(sheets), `${NAMES[index]} → ${to}`);
    });
  });

  it("a delete makes #REF! of exactly the formulas that read the deleted sheet on its own, and keeps every other value outside 3-D spans", () => {
    const random = seededRandom(baseSeed + 1);
    Array.from({ length: ROUNDS }).forEach(() => {
      const sheets = randomWorkbook(random);
      const index = Math.floor(random() * NAMES.length);
      const deleted = NAMES[index] ?? "";
      const [before, after] = [valuesOf(sheets).filter((_, position) => position !== index), valuesOf(sheetsOrProblem(withSheetDeleted(sheets, index)))];
      const kept = sheets.filter((_, position) => position !== index);
      kept.forEach((each, sheetIndex) =>
        each.data.forEach((cells, row) =>
          cells.forEach((cell, col) => {
            const value = after[sheetIndex]?.[row]?.[col];
            const text = typeof cell === "string" ? cell : "";
            const readsAlone = new RegExp(`[(+=]'?${deleted.replaceAll("'", "''")}'?!`).test(text);
            if (readsAlone) assert.ok(isSpreadsheetErrorValue(value), `${text} without ${deleted}: ${String(value)}`);
            else if (!THREE_D_SPAN.test(text)) assert.deepEqual(value, before[sheetIndex]?.[row]?.[col], `${text} without ${deleted}`);
          }),
        ),
      );
    });
  });
});

describe("renaming and deleting a sheet, with defined names", () => {
  const named = (): SpreadsheetSheet[] => [
    { name: "Report", data: [["=TaxRate*100", "=Base", "=Inputs!Local"]] },
    {
      name: "Inputs",
      data: [[0.1, 7, 3]],
      names: [
        { name: "TaxRate", refersTo: "=Inputs!$A$1" },
        { name: "Base", refersTo: "=B1" },
        { name: "Local", refersTo: "=C1", scope: "sheet" },
        { name: "Label", refersTo: "Inputs" },
      ],
    },
  ];

  it("renames the sheet in a definition, and every name keeps its value", () => {
    const renamed = sheetsOrProblem(withSheetRenamed(named(), 1, "Rates"));
    assert.deepEqual(
      renamed[1]?.names?.map((spec) => spec.refersTo),
      ["=Rates!$A$1", "=B1", "=C1", "Inputs"],
    );
    assert.deepEqual(valuesOf(renamed)[0]?.[0], [10, 7, 3]);
  });

  it("carries the deleted sheet's workbook names to the sheet before it, reading #REF!, and drops its own names", () => {
    const remaining = sheetsOrProblem(withSheetDeleted(named(), 1));
    assert.deepEqual(remaining[0]?.names, [
      { name: "TaxRate", refersTo: "=#REF!" },
      { name: "Base", refersTo: "=#REF!" },
      { name: "Label", refersTo: "Inputs" },
    ]);
  });

  it("keeps the workbook's settings on the first sheet when the first sheet's names pass to its heir", () => {
    const settings = { locale: "de-DE" };
    const book: SpreadsheetSheet[] = [
      { name: "Inputs", data: [[2]], settings, names: [{ name: "Rate", refersTo: "=4" }] },
      { name: "Report", data: [["=Rate*10"]] },
    ];
    const deleted = withSheetDeleted(book, 0);
    assert.ok(typeof deleted !== "string");
    assert.deepEqual(deleted, [{ name: "Report", data: [["=Rate*10"]], settings, names: [{ name: "Rate", refersTo: "=4" }] }]);
    assert.equal(calculatedWorkbook(deleted, NO_CUSTOM_FUNCTIONS).calculated[0]?.[0]?.[0], 40);
  });
});
