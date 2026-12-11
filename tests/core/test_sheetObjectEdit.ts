// The setSheet edit and the refusal of fields an edit does not read: the rules (sheetObjectEdit.ts,
// knownFields.ts) in both directions, the op through readEdits and applyWorkbookEdits, and a generated
// property: any run of setSheets leaves the sheet a model of last-given-wins predicts. The run prints its
// seed; rerun one with SET_SHEET_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { unknownFields, unknownFieldsProblem } from "../../src/core/knownFields.ts";
import { isSheetObjectField, sheetObjectChangeOf, sheetObjectChangePhrase, withSheetObjects, type SheetObjectChange } from "../../src/core/sheetObjectEdit.ts";
import { SHEET_OBJECT_FIELDS } from "../../src/core/sheetObjectFields.ts";
import { readEdits } from "../../src/core/editRequests.ts";
import { applyWorkbookEdits } from "../../src/core/workbookEdits.ts";
import type { SpreadsheetSheet } from "../../src/core/types.ts";
import { forTrials, pick, type Random } from "../engine/seededRandom.ts";

const data = (): SpreadsheetSheet["data"] => [
  [{ v: "Item" }, { v: "Amount" }],
  [{ v: "A" }, { v: 10 }],
  [{ v: "B" }, { v: 20 }],
];

const book = (): SpreadsheetSheet[] => [
  { name: "Data", data: data(), notes: [{ cell: "A1", text: "kept" }] },
  { name: "Other", data: [[{ v: 1 }]] },
];

const problemsOf = (raw: unknown[]): string[] => readEdits(raw).problems;

describe("unknownFields and unknownFieldsProblem", () => {
  it("find nothing when every field is known, and on an empty object", () => {
    assert.deepEqual(unknownFields({ op: "clear", range: "A1" }, ["op", "range"]), []);
    assert.deepEqual(unknownFields({}, ["op"]), []);
    assert.equal(unknownFieldsProblem({ op: "clear" }, ["op", "range"], "clear"), null);
  });

  it("name one unknown field, or several in the order written, with what is read", () => {
    assert.equal(unknownFieldsProblem({ op: "clear", x: 1 }, ["op", "range"], "clear"), '"x" is not a field of clear, which reads op, range');
    assert.equal(unknownFieldsProblem({ b: 1, op: "clear", a: 2 }, ["op"], "clear"), '"b", "a" are not fields of clear, which reads op');
  });

  it("count a key inherited by name, such as __proto__ written as JSON, as unknown", () => {
    const entry: Record<string, unknown> = JSON.parse('{"op": "clear", "__proto__": 1, "constructor": 2}');
    assert.deepEqual(unknownFields(entry, ["op"]), ["__proto__", "constructor"]);
  });
});

describe("sheetObjectChangeOf", () => {
  it("takes the sheet fields given, null included, and nothing else", () => {
    assert.deepEqual(sheetObjectChangeOf({ op: "setSheet", sheet: "Data", names: [], notes: null, merges: ["A1:B1"] }), {
      names: [],
      notes: null,
      merges: ["A1:B1"],
    });
  });

  it("is a problem when no sheet field is given", () => {
    assert.match(String(sheetObjectChangeOf({ op: "setSheet", sheet: "Data" })), /changes none of the sheet's conditionalFormats, .*pivots/);
  });

  it("knows exactly the fields it lists", () => {
    SHEET_OBJECT_FIELDS.forEach((field) => assert.ok(isSheetObjectField(field)));
    ["name", "data", "functions", "settings", "arrayFormulas", "dataTables", "scenarios", "iterativeCalculation", "toString", ""].forEach((field) =>
      assert.equal(isSheetObjectField(field), false, field),
    );
  });
});

describe("withSheetObjects", () => {
  it("replaces a field given, removes one given null, keeps one left out, and leaves the sheet it was given alone", () => {
    const sheet = book()[0];
    assert.ok(sheet !== undefined);
    const before = structuredClone(sheet);
    const after = withSheetObjects(sheet, { merges: ["A1:B1"], notes: null });
    assert.deepEqual(after, { name: "Data", data: data(), merges: ["A1:B1"] });
    assert.deepEqual(sheet, before);
  });

  it("stores a value it cannot read as given, as a create does", () => {
    const sheet = book()[1];
    assert.ok(sheet !== undefined);
    assert.deepEqual(withSheetObjects(sheet, { tables: "junk", freeze: 0 }), { name: "Other", data: [[{ v: 1 }]], tables: "junk", freeze: 0 });
  });

  it("removing a field the sheet does not have changes nothing", () => {
    const sheet = book()[1];
    assert.ok(sheet !== undefined);
    assert.deepEqual(withSheetObjects(sheet, { pivots: null }), sheet);
  });
});

describe("sheetObjectChangePhrase", () => {
  it("says what was set and what removed", () => {
    assert.equal(sheetObjectChangePhrase("Data", { names: [], tables: [] }), 'set names, tables on sheet "Data"');
    assert.equal(sheetObjectChangePhrase("Data", { notes: null }), 'removed notes from sheet "Data"');
    assert.equal(sheetObjectChangePhrase("Q 1", { merges: [], notes: null }), 'set merges on sheet "Q 1"; removed notes from sheet "Q 1"');
  });
});

describe("readEdits: setSheet and fields no op reads", () => {
  it("reads a setSheet", () => {
    assert.deepEqual(readEdits([{ op: "setSheet", sheet: "Data", freeze: { rows: 1 }, notes: null }]).requests, [
      { op: "setSheet", sheet: "Data", change: { freeze: { rows: 1 }, notes: null } },
    ]);
  });

  it("refuses a setSheet without a sheet or without a field to change", () => {
    assert.deepEqual(problemsOf([{ op: "setSheet", names: [] }]), ['edit 1 (setSheet): "sheet" is missing, not text.']);
    assert.match(problemsOf([{ op: "setSheet", sheet: "Data" }])[0] ?? "", /^edit 1 \(setSheet\): it changes none of the sheet's/);
  });

  it("refuses the sheet fields setSheet does not change", () => {
    ["functions", "settings", "arrayFormulas", "dataTables", "scenarios", "iterativeCalculation", "name", "data"].forEach((field) =>
      assert.match(problemsOf([{ op: "setSheet", sheet: "Data", names: [], [field]: [] }])[0] ?? "", new RegExp(`"${field}" is not a field of setSheet`)),
    );
  });

  it("points a sheet field given to another op at setSheet", () => {
    assert.deepEqual(problemsOf([{ op: "set", cell: "C1", v: "x", conditionalFormats: [] }]), [
      'edit 1 (set): "conditionalFormats" is not a field of set, which reads op, cell, v, f, s; a sheet\'s conditionalFormats is changed with {"op": "setSheet", "sheet": "Data", "conditionalFormats": …}.',
    ]);
  });

  it("refuses a fill's values flag, a sort level's ascending and a cell's note", () => {
    assert.match(problemsOf([{ op: "fill", from: "A1", range: "A2", values: true }])[0] ?? "", /"values" is not a field of fill, which reads op, from, range/);
    assert.match(
      problemsOf([{ op: "sort", range: "A2:B3", by: [{ column: "B", ascending: false }] }])[0] ?? "",
      /entry 1 of "by", which reads column, descending/,
    );
    assert.match(
      problemsOf([{ op: "setRows", cell: "A1", rows: [[{ v: 1, note: "x" }]] }])[0] ?? "",
      /entry 1 of row 1 cannot be written: "note" is not a field of a cell, which reads v, f, s/,
    );
  });

  it("still reads every op with exactly its own fields", () => {
    const edits = [
      { op: "set", cell: "A1", v: 1, f: "0", s: null },
      { op: "setRows", cell: "A1", rows: [[1]] },
      { op: "clear", range: "A1" },
      { op: "fill", from: "A1", range: "A2" },
      { op: "sort", range: "A1:B2", by: [{ column: "A", descending: true }] },
      { op: "appendRows", sheet: "Data", rows: [[1]] },
      { op: "addSheet", name: "N", rows: [[1]] },
      { op: "renameSheet", sheet: "A", name: "B" },
      { op: "deleteSheet", sheet: "A" },
      { op: "insertRows", range: "2:3" },
    ];
    assert.deepEqual(readEdits(edits).problems, []);
  });
});

const applied = (raw: unknown[], sheets = book()) => applyWorkbookEdits(sheets, readEdits(raw).requests);

describe("applyWorkbookEdits: setSheet", () => {
  it("changes the named sheet's objects and says so", () => {
    const outcome = applied([{ op: "setSheet", sheet: "other", merges: ["A1:B1"] }]);
    assert.ok(outcome.ok);
    assert.deepEqual(outcome.sheets[1], { name: "Other", data: [[{ v: 1 }]], merges: ["A1:B1"] });
    assert.deepEqual(outcome.sheets[0], book()[0]);
    assert.deepEqual(outcome.changes, ['set merges on sheet "Other"']);
    assert.deepEqual([outcome.written, outcome.cleared], [[], []]);
  });

  it("refuses a sheet that does not exist", () => {
    const outcome = applied([{ op: "setSheet", sheet: "Nope", notes: null }]);
    assert.deepEqual(outcome.ok ? [] : outcome.problems, ['edit 1 (setSheet): the workbook has no sheet named "Nope"']);
  });

  it("refuses the same field set twice on a sheet, and allows two fields or two sheets", () => {
    const twice = applied([
      { op: "setSheet", sheet: "Data", names: [] },
      { op: "setSheet", sheet: "Data", notes: null, names: null },
    ]);
    assert.deepEqual(twice.ok ? [] : twice.problems, ['edit 2 (setSheet): edits 1 and 2 conflict: both set names on sheet "Data"']);
    assert.ok(
      applied([
        { op: "setSheet", sheet: "Data", names: [] },
        { op: "setSheet", sheet: "Data", notes: null },
        { op: "setSheet", sheet: "Other", names: [] },
      ]).ok,
    );
  });

  it("refuses a setSheet of a sheet a later edit deletes", () => {
    const outcome = applied([
      { op: "setSheet", sheet: "Other", notes: [] },
      { op: "deleteSheet", sheet: "Other" },
    ]);
    assert.deepEqual(outcome.ok ? [] : outcome.problems, ['edit 2 (deleteSheet): edits 1 and 2 conflict: edit 1 changes sheet "Other" and edit 2 deletes it']);
  });

  it("follows a rename, and the objects it set move with a later insert of rows", () => {
    const outcome = applied([
      { op: "renameSheet", sheet: "Data", name: "Sales" },
      { op: "setSheet", sheet: "Sales", merges: ["A2:B2"], conditionalFormats: [{ range: "B2:B3", type: "dataBar" }] },
      { op: "insertRows", range: "Sales!1" },
    ]);
    assert.ok(outcome.ok, outcome.ok ? "" : outcome.problems.join(" | "));
    assert.deepEqual(outcome.sheets[0]?.merges, ["A3:B3"]);
    assert.deepEqual(outcome.sheets[0]?.conditionalFormats, [{ range: "B3:B4", type: "dataBar" }]);
  });
});

const SEED = Number(process.env["SET_SHEET_SEED"] ?? Date.now() % 1_000_000);
const TRIALS = 200;
const EDITS_PER_CALL = 4;

/** A value for a field: null to remove, or one of a few shapes, valid or not. */
const valueFor = (random: Random, field: string): unknown =>
  pick(random, [null, [], [{ tag: field, at: Math.floor(random() * 9) }], { rows: 1 }, "text", 0, false]);

/** A setSheet on one of the sheets giving one to three fields, each field at most once across the call. */
function setSheetEdit(random: Random, used: Set<string>): { op: "setSheet"; sheet: string } & SheetObjectChange {
  const sheet = pick(random, ["Data", "Other"]);
  const fields = Array.from({ length: 1 + Math.floor(random() * 3) }, () => pick(random, SHEET_OBJECT_FIELDS)).filter(
    (field) => !used.has(`${sheet}:${field}`),
  );
  fields.forEach((field) => used.add(`${sheet}:${field}`));
  return { op: "setSheet", sheet, ...Object.fromEntries(fields.map((field) => [field, valueFor(random, field)])) };
}

/** The sheets the model predicts: each field given last wins, null removed. */
function modelled(sheets: SpreadsheetSheet[], edits: ({ sheet: string } & Record<string, unknown>)[]): unknown[] {
  return sheets.map((sheet) => {
    const record: Record<string, unknown> = { ...structuredClone(sheet) };
    edits
      .filter((edit) => edit.sheet === sheet.name)
      .forEach((edit) =>
        Object.entries(edit)
          .filter(([key]) => isSheetObjectField(key))
          .forEach(([key, value]) => (value === null ? delete record[key] : (record[key] = value))),
      );
    return record;
  });
}

describe(`setSheet against last-given-wins (seed ${SEED})`, () => {
  it("leaves every sheet as the model predicts, the cells untouched", () => {
    forTrials(SEED, TRIALS, (random) => {
      const used = new Set<string>();
      const edits = Array.from({ length: 1 + Math.floor(random() * EDITS_PER_CALL) }, () => setSheetEdit(random, used)).filter(
        (edit) => Object.keys(edit).length > 2,
      );
      if (edits.length === 0) return;
      const outcome = applyWorkbookEdits(book(), readEdits(edits).requests);
      assert.ok(outcome.ok, `seed ${SEED}: ${outcome.ok ? "" : outcome.problems.join(" | ")}`);
      assert.deepEqual(outcome.sheets, modelled(book(), edits), `seed ${SEED}: ${JSON.stringify(edits)}`);
    });
  });
});
