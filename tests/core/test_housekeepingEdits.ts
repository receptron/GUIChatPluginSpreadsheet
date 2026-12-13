// The housekeeping edits through applyWorkbookEdits and the tool call: each op on examples, accepted and refused, and
// generated properties against the same change written cell by cell with `set` (#1079's method), deep-equal on the
// stored sheets; removeDuplicates against pandas' drop_duplicates (the fixture's generator is
// tests/tools/generate_remove_duplicates_reference.py), and a copied or moved sheet calculating as before. The runs
// print their seed; rerun one with HOUSEKEEPING_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { applyWorkbookEdits } from "../../src/core/workbookEdits.ts";
import { readEdits } from "../../src/core/editRequests.ts";
import { calculatedWorkbook } from "../../src/core/workbookCells.ts";
import { filteredEngineSheetsOf } from "../../src/core/filteredEngineSheets.ts";
import { calculateSheet } from "../../src/engine/index.ts";
import { isSpreadsheetErrorValue } from "../../src/engine/spreadsheet-errors.ts";
import { pluginCore } from "../../src/core/plugin.ts";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.ts";
import { indexToColumn } from "../../src/engine/parser.ts";
import { isRecord } from "../../src/engine/guards.ts";
import type { SpreadsheetSheet, StorableCell } from "../../src/core/types.ts";
import { hostContext, memoryFiles } from "./memoryFiles.ts";
import { forTrials, pick, type Random } from "../engine/seededRandom.ts";

const SEED = Number(process.env["HOUSEKEEPING_SEED"] ?? Date.now() % 1_000_000);
const TRIALS = 150;

function applied(sheets: SpreadsheetSheet[], raw: unknown[]): { sheets: SpreadsheetSheet[]; changes: string[] } | string[] {
  const read = readEdits(raw);
  assert.deepEqual(read.problems, []);
  const outcome = applyWorkbookEdits(sheets, read.requests);
  return outcome.ok ? { sheets: outcome.sheets, changes: outcome.changes } : outcome.problems;
}

function accepted(sheets: SpreadsheetSheet[], raw: unknown[]): { sheets: SpreadsheetSheet[]; changes: string[] } {
  const result = applied(sheets, raw);
  if (Array.isArray(result)) throw new Error(result.join(" | "));
  return result;
}

const refused = (sheets: SpreadsheetSheet[], raw: unknown[]): string => {
  const result = applied(sheets, raw);
  return Array.isArray(result) ? result.join(" | ") : "accepted";
};

const valueOf = (cell: StorableCell | undefined): unknown => (isRecord(cell) ? (cell["v"] ?? null) : (cell ?? null));

/** A sheet's stored values as a grid without trailing blanks, for comparing what moved where. */
const valueGrid = (sheet: SpreadsheetSheet | undefined): unknown[][] => {
  const rows = (sheet?.data ?? []).map((cells) => {
    const values = cells.map((cell) => (valueOf(cell) === "" ? null : valueOf(cell)));
    const last = values.findLastIndex((value) => value !== null);
    return values.slice(0, last + 1);
  });
  return rows.slice(0, rows.findLastIndex((cells) => cells.length > 0) + 1);
};

const book = (): SpreadsheetSheet[] => [
  {
    name: "Data",
    data: [
      ["Name", "Qty", "Tag"],
      ["Widget A", 1, "  a  b "],
      ["Widget B", 2, "x,y,z"],
      ["Widget A", 1, " =A1"],
      ["widget a", 1, "q"],
      [null, "=B2*2", "=Model!A1"],
    ],
    notes: [{ cell: "A4", text: "dup" }],
  },
  {
    name: "Model",
    data: [[5, "=Model!A1*2", "=A1+Data!B2"]],
    names: [
      { name: "Rate", refersTo: "=Model!$A$1", scope: "sheet" },
      { name: "G", refersTo: "=Model!$A$1" },
    ],
  },
];

/** The book with its Data sheet given `extra`. */
function dataWith(extra: Partial<SpreadsheetSheet>): SpreadsheetSheet[] {
  const [data, ...others] = book();
  if (data === undefined) throw new Error("book has no Data sheet");
  return [{ ...data, ...extra }, ...others];
}

describe("replace", () => {
  it("replaces in a whole column, any case, and says how many", () => {
    const { sheets, changes } = accepted(book(), [{ op: "replace", find: "widget a", replacement: "Widget Alpha", range: "Data!A:A" }]);
    assert.deepEqual(
      valueGrid(sheets[0]).map((row) => row[0] ?? null),
      ["Name", "Widget Alpha", "Widget B", "Widget Alpha", "Widget Alpha", null],
    );
    assert.deepEqual(changes, ['replaced 3 occurrence(s) of "widget a" in 3 cell(s) of Data!A1:A6']);
  });

  it("leaves formulas alone unless asked, then rewrites them and leaves those it would break, naming them", () => {
    assert.deepEqual(accepted(book(), [{ op: "replace", find: "B2", replacement: "B3" }]).changes, [
      'replaced 0 occurrence(s) of "B2" in 0 cell(s) of every sheet',
    ]);
    const { sheets } = accepted(book(), [{ op: "replace", find: "B2", replacement: "B3", includeFormulas: true }]);
    assert.equal(valueOf(sheets[0]?.data[5]?.[1]), "=B3*2");
    assert.equal(valueOf(sheets[1]?.data[0]?.[2]), "=A1+Data!B3");
    const broken = accepted(book(), [{ op: "replace", find: "*2", replacement: "*", includeFormulas: true }]);
    assert.deepEqual(broken.sheets, book());
    assert.match(
      broken.changes[0] ?? "",
      /left 2 cell\(s\) as they were: Data!B6 \(Excel could not read =B2\*\), Model!B1 \(Excel could not read =Model!A1\*\)/,
    );
  });

  it("replaces by pattern on one sheet, and enters the new text as typed", () => {
    const { sheets } = accepted(book(), [{ op: "replace", find: "(\\w+) (\\w)", replacement: "$2-$1", searchByRegex: true, sheet: "Data" }]);
    assert.deepEqual(
      valueGrid(sheets[0]).map((row) => row[0] ?? null),
      ["Name", "A-Widget", "B-Widget", "A-Widget", "a-widget", null],
    );
    const typed = accepted(
      [{ name: "S", data: [["n1", 5]] }],
      [
        { op: "replace", find: "n", replacement: "" },
        { op: "replace", find: "5", replacement: "50" },
      ],
    );
    assert.deepEqual(typed.sheets[0]?.data, [[{ v: "1" }, { v: "50" }]]);
  });

  it("refuses a pattern it cannot read, a sheet that is not there, and a write an earlier edit made", () => {
    assert.match(
      refused(book(), [{ op: "replace", find: "(", replacement: "", searchByRegex: true }]),
      /edit 1 \(replace\): "find" is not a regular expression/,
    );
    assert.match(refused(book(), [{ op: "replace", find: "a", replacement: "b", sheet: "Nope" }]), /no sheet named "Nope"/);
    assert.match(
      refused(book(), [
        { op: "set", cell: "Data!A2", v: "Widget A" },
        { op: "replace", find: "Widget", replacement: "W" },
      ]),
      /edits 1 and 2 conflict/,
    );
    assert.match(refused(book(), [{ op: "replace", find: "(a)", replacement: "$2", searchByRegex: true }]), /names a group/);
  });
});

describe("duplicateSheet and moveSheet", () => {
  it("copies a sheet after it, its formulas and sheet names naming the copy, workbook names left behind", () => {
    const { sheets, changes } = accepted(book(), [{ op: "duplicateSheet", sheet: "Model", name: "Model (High)" }]);
    assert.deepEqual(
      sheets.map((sheet) => sheet.name),
      ["Data", "Model", "Model (High)"],
    );
    assert.deepEqual(sheets[2]?.data, [[5, "='Model (High)'!A1*2", "=A1+Data!B2"]]);
    assert.deepEqual(sheets[2]?.names, [{ name: "Rate", refersTo: "='Model (High)'!$A$1", scope: "sheet" }]);
    assert.deepEqual(sheets.slice(0, 2), book());
    assert.deepEqual(changes, ['copied sheet "Model" as "Model (High)" after it, rewriting 1 formula(s) on the copy that named it']);
  });

  it("refuses a name taken, a sheet holding tables, and a sheet that is not there", () => {
    assert.match(refused(book(), [{ op: "duplicateSheet", sheet: "Model", name: "data" }]), /edit 1 \(duplicateSheet\):/);
    const withTable = dataWith({ tables: [{ name: "T", range: "A1:C6" }] });
    assert.match(refused(withTable, [{ op: "duplicateSheet", sheet: "Data", name: "Copy" }]), /holds tables/);
    assert.match(refused(book(), [{ op: "duplicateSheet", sheet: "Nope", name: "Copy" }]), /no sheet named "Nope"/);
  });

  it("moves a tab, formulas unchanged, and refuses a position past the last", () => {
    const { sheets, changes } = accepted(book(), [{ op: "moveSheet", sheet: "Model", index: 0 }]);
    assert.deepEqual(sheets, [book()[1], book()[0]]);
    assert.deepEqual(changes, ['moved sheet "Model" to tab 1']);
    assert.deepEqual(accepted(book(), [{ op: "moveSheet", sheet: "Model", index: 1 }]).changes, []);
    assert.match(refused(book(), [{ op: "moveSheet", sheet: "Model", index: 2 }]), /"index" is 2, past the last tab, which is 1/);
  });

  it("a copy and a moved tab are tracked by later edits of the call", () => {
    const { sheets } = accepted(book(), [
      { op: "duplicateSheet", sheet: "Model", name: "Copy" },
      { op: "moveSheet", sheet: "Copy", index: 0 },
      { op: "set", cell: "Copy!A1", v: 7 },
    ]);
    assert.deepEqual(
      sheets.map((sheet) => sheet.name),
      ["Copy", "Data", "Model"],
    );
    assert.deepEqual(sheets[0]?.data[0]?.[0], { v: 7 });
  });
});

describe("removeDuplicates", () => {
  it("keeps the first of each, shifts the kept rows up inside the range and clears the rest, notes too", () => {
    const { sheets, changes } = accepted(book(), [{ op: "removeDuplicates", range: "Data!A2:C5", columns: ["A", "B"] }]);
    assert.deepEqual(valueGrid(sheets[0]), [
      ["Name", "Qty", "Tag"],
      ["Widget A", 1, "  a  b "],
      ["Widget B", 2, "x,y,z"],
      ["widget a", 1, "q"],
      [],
      [null, "=B2*2", "=Model!A1"],
    ]);
    assert.deepEqual(sheets[0]?.notes, []);
    assert.deepEqual(changes, ["removed 1 duplicate row(s) from Data!A2:C5, comparing A, B and keeping the first of each"]);
  });

  it("compares every column of the range when none are named, and changes nothing without duplicates", () => {
    const { changes } = accepted(book(), [{ op: "removeDuplicates", range: "Data!A2:C5" }]);
    assert.deepEqual(changes, ["removed 0 duplicate row(s) from Data!A2:C5, comparing A, B, C and keeping the first of each"]);
  });

  it("refuses a column outside the range, a hidden row, and a removed row an earlier edit wrote", () => {
    assert.match(refused(book(), [{ op: "removeDuplicates", range: "Data!A2:B5", columns: ["C"] }]), /outside the range/);
    const hidden = dataWith({ rows: [{ row: 3, hidden: true }] });
    assert.match(refused(hidden, [{ op: "removeDuplicates", range: "Data!A2:C5" }]), /hidden/);
    assert.match(
      refused(book(), [
        { op: "set", cell: "Data!B4", v: 1 },
        { op: "removeDuplicates", range: "Data!A2:B5" },
      ]),
      /edits 1 and 2 conflict: edit 1 writes Data!B4/,
    );
  });
});

describe("splitColumn and trimWhitespace", () => {
  it("splits one column rightwards, entering the parts as typed, and counts what it overwrote", () => {
    const sheets: SpreadsheetSheet[] = [{ name: "S", data: [["a,1,2024-01-05", "old"], ["b"], ["=A1", 3], ["x,=1"]] }];
    const { sheets: after, changes } = accepted(sheets, [{ op: "splitColumn", range: "S!A:A" }]);
    assert.deepEqual(after[0]?.data, [[{ v: "a" }, { v: "1" }, { v: "2024-01-05" }], ["b"], ["=A1", 3], ["x,=1"]]);
    assert.deepEqual(changes, [
      'split 1 cell(s) of S!A1:A4 at ",", overwriting 1 cell(s) to their right that held a value, leaving 1 cell(s) as they were: a part would start with = and be entered as a formula',
    ]);
    assert.match(refused(sheets, [{ op: "splitColumn", range: "S!A1:B2" }]), /more than one column/);
  });

  it("trims text cells and leaves those that would read as a formula", () => {
    const { sheets, changes } = accepted(book(), [{ op: "trimWhitespace", range: "Data!C:C" }]);
    assert.equal(valueOf(sheets[0]?.data[1]?.[2]), "a b");
    assert.equal(valueOf(sheets[0]?.data[3]?.[2]), " =A1");
    assert.deepEqual(changes, [
      "trimmed the whitespace of 1 cell(s) of Data!C1:C6, leaving 1 cell(s) as they were: trimmed, they would read as a number, date or formula",
    ]);
  });
});

const WORDS = ["ab", "Ab", "a b", " x  y ", "a,b", "b,,a", "aab", "12", " 12 ", "=A1", " =B1", "", "AB,ab"];

const cellOf = (random: Random): StorableCell =>
  pick<() => StorableCell>(random, [() => null, () => pick(random, WORDS), () => Math.floor(random() * 3), () => ({ v: pick(random, WORDS), f: "@" })])();

const sheetOf = (random: Random, name: string): SpreadsheetSheet => ({
  name,
  data: Array.from({ length: 1 + Math.floor(random() * 5) }, () => Array.from({ length: 1 + Math.floor(random() * 4) }, () => cellOf(random))),
});

/** Every stored value of `sheet` with where it is. */
const placedValues = (sheet: SpreadsheetSheet): { row: number; col: number; value: unknown }[] =>
  sheet.data.flatMap((cells, row) => cells.map((cell, col) => ({ row, col, value: valueOf(cell) })));

const setAt = (sheet: string, row: number, col: number, v: string) => ({ op: "set", cell: `${sheet}!${indexToColumn(col)}${row + 1}`, v });

/** Plain text replaced, the oracle's own way: split on each match, any case unless `matchCase`. */
function replacedPlain(text: string, find: string, replacement: string, matchCase: boolean): string {
  if (matchCase) return text.split(find).join(replacement);
  const at = text.toLowerCase().indexOf(find.toLowerCase());
  return at < 0 ? text : `${text.slice(0, at)}${replacement}${replacedPlain(text.slice(at + find.length), find, replacement, false)}`;
}

/** The `set` edits writing what a plain replace over every sheet writes, cell by cell. */
const replaceSets = (sheets: SpreadsheetSheet[], find: string, replacement: string, matchCase: boolean) =>
  sheets.flatMap((sheet) =>
    placedValues(sheet).flatMap(({ row, col, value }) => {
      const text = typeof value === "number" ? String(value) : value;
      if (typeof text !== "string" || text.startsWith("=")) return [];
      const after = replacedPlain(text, find, replacement, matchCase);
      return after === text || after.startsWith("=") ? [] : [setAt(sheet.name, row, col, after)];
    }),
  );

/** The `set` edits writing what a trim of a whole sheet writes. */
const trimSets = (sheet: SpreadsheetSheet) =>
  placedValues(sheet).flatMap(({ row, col, value }) => {
    if (typeof value !== "string" || value.startsWith("=")) return [];
    const after = value
      .split(/\s+/u)
      .filter((word) => word !== "")
      .join(" ");
    return after === value || after.startsWith("=") ? [] : [setAt(sheet.name, row, col, after)];
  });

/** The `set` edits writing what a split of column A at "," writes. */
const splitSets = (sheet: SpreadsheetSheet) =>
  placedValues(sheet).flatMap(({ row, col, value }) => {
    if (col !== 0 || typeof value !== "string" || value.startsWith("=") || !value.includes(",")) return [];
    const parts = value.split(",");
    return parts.some((part) => part.startsWith("=")) ? [] : parts.map((part, offset) => setAt(sheet.name, row, offset, part));
  });

/** What applying `raw` leaves, or the edits' own problems. */
const outcomeOf = (sheets: SpreadsheetSheet[], raw: unknown[]): SpreadsheetSheet[] | string[] => {
  if (raw.length === 0) return sheets;
  const result = applied(sheets, raw);
  return Array.isArray(result) ? result : result.sheets;
};

describe(`replace, trimWhitespace and splitColumn against the same writes cell by cell (seed ${SEED})`, () => {
  it("leave the stored sheets equal", () => {
    forTrials(SEED, TRIALS, (random) => {
      const sheets = [sheetOf(random, "S"), sheetOf(random, "T")];
      const [find, replacement, matchCase] = [pick(random, ["a", "ab", "A", "b,", " "]), pick(random, ["", "z", "AB", "=", "1"]), random() < 0.5];
      const context = `seed ${SEED}: ${JSON.stringify({ sheets, find, replacement, matchCase })}`;
      const replaced = outcomeOf(sheets, [{ op: "replace", find, replacement, matchCase }]);
      assert.deepEqual(replaced, outcomeOf(sheets, replaceSets(sheets, find, replacement, matchCase)), context);
      assert.deepEqual(outcomeOf(sheets, [{ op: "trimWhitespace", range: "S!A:Z" }]), outcomeOf(sheets, trimSets(sheets[0] ?? sheetOf(random, "S"))), context);
      assert.deepEqual(outcomeOf(sheets, [{ op: "splitColumn", range: "S!A:A" }]), outcomeOf(sheets, splitSets(sheets[0] ?? sheetOf(random, "S"))), context);
    });
  });
});

/** The rows drop_duplicates keeps, the oracle's own way: each row keyed by its values' types and texts. */
const keptByKey = (rows: readonly unknown[][], columns: readonly number[]): number[] => {
  const key = (row: readonly unknown[]): string =>
    JSON.stringify(columns.map((col) => ((row[col] ?? "") === "" ? "blank" : `${typeof row[col]}:${String(row[col])}`)));
  return rows.flatMap((row, index) => (rows.slice(0, index).some((earlier) => key(earlier) === key(row)) ? [] : [index]));
};

/** A sheet of `rows` from row 2, under a header, with a note on each row's first cell. */
const tableSheet = (rows: readonly unknown[][]): SpreadsheetSheet => ({
  name: "D",
  data: [
    ["h1", "h2", "h3", "h4"],
    ...rows.map((row): StorableCell[] => row.map((value) => (value === null || value === undefined ? null : (value as StorableCell)))),
  ],
  notes: rows.map((_, index) => ({ cell: `A${index + 2}`, text: `row ${index}` })),
});

/** What removeDuplicates over the rows under the header leaves: the values grid and the notes kept. */
function removed(rows: readonly unknown[][], width: number, columns: readonly number[] | null): { grid: unknown[][]; notes: unknown } {
  const range = `D!A2:${indexToColumn(Math.max(width, 1) - 1)}${rows.length + 1}`;
  const raw = columns === null ? { op: "removeDuplicates", range } : { op: "removeDuplicates", range, columns: columns.map((col) => indexToColumn(col)) };
  const after = rows.length === 0 ? [tableSheet(rows)] : accepted([tableSheet(rows)], [raw]).sheets;
  return { grid: valueGrid(after[0]), notes: after[0]?.notes };
}

/** The grid and notes a removal keeping `kept` leaves. */
const expectedRemoval = (rows: readonly unknown[][], kept: readonly number[]) => ({
  grid: valueGrid(tableSheet(kept.map((index) => rows[index] ?? []))),
  notes: kept.map((index, position) => ({ cell: `A${position + 2}`, text: `row ${index}` })),
});

describe("removeDuplicates against pandas drop_duplicates(keep='first')", () => {
  const recorded: unknown = JSON.parse(readFileSync(path.join(import.meta.dirname, "fixtures/housekeeping/pandas_drop_duplicates.json"), "utf8"));
  const cases = isRecord(recorded) && Array.isArray(recorded["cases"]) ? recorded["cases"].filter(isRecord) : [];

  it("keeps the rows pandas keeps, in order, for every recorded table", () => {
    assert.ok(cases.length > 0);
    cases.forEach((entry) => {
      const rows = Array.isArray(entry["rows"]) ? entry["rows"].filter((row): row is unknown[] => Array.isArray(row)) : [];
      const columns = Array.isArray(entry["columns"]) ? entry["columns"].filter((col): col is number => typeof col === "number") : [];
      const kept = Array.isArray(entry["kept"]) ? entry["kept"].filter((index): index is number => typeof index === "number") : [];
      const width = rows.reduce((widest, row) => Math.max(widest, row.length), 0);
      assert.deepEqual(removed(rows, width, columns), expectedRemoval(rows, kept), JSON.stringify(entry));
    });
  });
});

describe(`removeDuplicates against an oracle of its own (seed ${SEED})`, () => {
  it("keeps the first row of each, notes along, on generated tables", () => {
    forTrials(SEED, TRIALS, (random) => {
      const width = 1 + Math.floor(random() * 3);
      const rows = Array.from({ length: Math.floor(random() * 8) }, () => Array.from({ length: width }, () => pick(random, [null, 1, 2, "a", "A", true])));
      const columns = random() < 0.5 ? null : [Math.floor(random() * width)];
      const kept = keptByKey(rows, columns ?? Array.from({ length: width }, (_, col) => col));
      assert.deepEqual(removed(rows, width, columns), expectedRemoval(rows, kept), `seed ${SEED}: ${JSON.stringify({ rows, columns })}`);
    });
  });
});

const FORMULAS = ["=A1*2", "=Model!B1+1", "=Data!A1", "=SUM(Model!A1:B2)", "=Rate+1", '=A2&"x"'];

const modelBook = (random: Random): SpreadsheetSheet[] => {
  const cell = (): StorableCell => (random() < 0.5 ? Math.floor(random() * 9) : pick(random, FORMULAS));
  const grid = (): StorableCell[][] => Array.from({ length: 3 }, () => Array.from({ length: 3 }, cell));
  return [
    { name: "Data", data: grid() },
    { name: "Model", data: grid(), names: [{ name: "Rate", refersTo: "=Model!$A$1", scope: "sheet" }] },
    { name: "Other", data: grid(), names: [{ name: "Rate", refersTo: "=Other!$B$1", scope: "sheet" }] },
  ];
};

const calculatedBy = (sheets: SpreadsheetSheet[]): Map<string, unknown> => {
  const workbook = calculatedWorkbook(sheets, NO_CUSTOM_FUNCTIONS);
  return new Map(sheets.map((sheet, index) => [sheet.name, JSON.stringify(workbook.calculated[index])]));
};

/** Whether a circular reference runs through `source` and another sheet: the copy, which no sheet reads, is then off it. */
const loopLeaves = (sheets: SpreadsheetSheet[], source: string): boolean => {
  const engineSheets = filteredEngineSheetsOf(sheets, NO_CUSTOM_FUNCTIONS);
  return engineSheets.some((sheet) =>
    (calculateSheet(sheet, engineSheets, { skipFormatting: true }).circularLoops ?? []).some(
      (loop) => loop.some((cell) => cell.sheet === source) && loop.some((cell) => cell.sheet !== source),
    ),
  );
};

/** A calculated value stored back as itself: an error as its literal formula, a blank as nothing. */
const frozenCell = (value: unknown): StorableCell => {
  if (isSpreadsheetErrorValue(value)) return `=${value.code}`;
  return typeof value === "number" || typeof value === "string" || typeof value === "boolean" ? value : null;
};

/** The copy calculated over every other sheet frozen to its values: what it must be, as no sheet reads it. */
const copyOverFrozen = (after: SpreadsheetSheet[]): unknown => {
  const calculated = calculatedWorkbook(after, NO_CUSTOM_FUNCTIONS).calculated;
  const frozen = after.map((sheet, index) => (sheet.name === "Copy" ? sheet : { ...sheet, data: (calculated[index] ?? []).map((row) => row.map(frozenCell)) }));
  return calculatedBy(frozen).get("Copy");
};

describe("a copy of a sheet on a loop through another sheet", () => {
  // HOUSEKEEPING_SEED=977834 drew this: Data!A1 sums Model!A1:B2, and Model!B2 reads Data!A1 back.
  const book = (modelB2: StorableCell): SpreadsheetSheet[] => [
    { name: "Data", data: [["=SUM(Model!A1:B2)"], [6], ["=A1*2"]] },
    {
      name: "Model",
      data: [
        ["=Model!B1+1", '=A2&"x"'],
        [1, modelB2],
      ],
    },
  ];
  const copied = (sheets: SpreadsheetSheet[]): Map<string, unknown> =>
    calculatedBy(accepted(sheets, [{ op: "duplicateSheet", sheet: "Data", name: "Copy" }]).sheets);

  it("is off the loop: it reads the loop as an outside cell does, where its source shows the loop's #REF!", () => {
    const now = copied(book("=Data!A1"));
    assert.ok(loopLeaves(book("=Data!A1"), "Data"));
    assert.equal(now.get("Data"), JSON.stringify([["#REF!"], [6], ["#REF!"]]));
    assert.equal(now.get("Copy"), JSON.stringify([["#VALUE!"], [6], ["#VALUE!"]]));
  });

  it("calculates as its source once the loop is broken", () => {
    const now = copied(book("=#REF!"));
    assert.ok(!loopLeaves(book("=#REF!"), "Data"));
    assert.equal(now.get("Copy"), now.get("Data"));
    assert.equal(now.get("Copy"), JSON.stringify([["#VALUE!"], [6], ["#VALUE!"]]));
  });
});

describe(`a copied or moved sheet calculates as before (seed ${SEED})`, () => {
  it("a copy calculates as its source, and every other sheet is stored and calculated as it was", () => {
    forTrials(SEED, TRIALS, (random) => {
      const sheets = modelBook(random);
      const source = pick(random, ["Data", "Model", "Other"]);
      const after = accepted(sheets, [{ op: "duplicateSheet", sheet: source, name: "Copy" }]).sheets;
      const [before, now] = [calculatedBy(sheets), calculatedBy(after)];
      const context = `seed ${SEED}: ${source} ${JSON.stringify(sheets)}`;
      assert.equal(now.get("Copy"), copyOverFrozen(after), context);
      if (!loopLeaves(sheets, source)) assert.equal(now.get("Copy"), now.get(source), context);
      sheets.forEach((sheet) => assert.equal(now.get(sheet.name), before.get(sheet.name), context));
      assert.deepEqual(
        after.filter((sheet) => sheet.name !== "Copy"),
        sheets,
        context,
      );
    });
  });

  it("moving tabs reorders them as a list does and changes no sheet's values", () => {
    forTrials(SEED, TRIALS, (random) => {
      const sheets = modelBook(random);
      const moves = Array.from({ length: 1 + Math.floor(random() * 3) }, () => ({
        sheet: pick(random, ["Data", "Model", "Other"]),
        index: Math.floor(random() * 3),
      }));
      const order = moves.reduce(
        (names, { sheet, index }) => {
          const without = names.filter((name) => name !== sheet);
          return [...without.slice(0, index), sheet, ...without.slice(index)];
        },
        ["Data", "Model", "Other"],
      );
      const after = accepted(
        sheets,
        moves.map((move) => ({ op: "moveSheet", ...move })),
      ).sheets;
      const context = `seed ${SEED}: ${JSON.stringify(moves)}`;
      assert.deepEqual(
        after.map((sheet) => sheet.name),
        order,
        context,
      );
      assert.deepEqual(calculatedBy(after), calculatedBy(sheets), context);
    });
  });
});

describe("the housekeeping edits through the tool call", () => {
  it("answer with what changed, removeDuplicates reading the workbook's calculated values", async () => {
    const files = memoryFiles();
    const created = await pluginCore.execute(hostContext(files), { title: "Tidy", sheets: book() });
    const saved = /Saved to (\S+) \(version/.exec(created.message)?.[1] ?? "";
    const edited = await pluginCore.execute(hostContext(files), {
      title: "Tidy",
      path: saved,
      edits: [
        { op: "trimWhitespace", range: "Data!C:C" },
        { op: "removeDuplicates", range: "Data!A2:B5" },
        { op: "duplicateSheet", sheet: "Model", name: "Model (High)" },
      ],
    });
    assert.match(edited.message, /Trimmed the whitespace of 1 cell\(s\) of Data!C1:C6/);
    assert.match(edited.message, /Removed 1 duplicate row\(s\) from Data!A2:B5/);
    assert.match(edited.message, /Copied sheet "Model" as "Model \(High\)" after it/);
  });
});
