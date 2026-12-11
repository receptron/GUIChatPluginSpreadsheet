// JSON records flattened as pandas json_normalize flattens them (jsonNormalize.ts), checked against tables pandas
// 3.0.5 made (tests/tools/generate_json_normalize_reference.py), read from JSON or JSON Lines text (jsonRecords.ts),
// and turned into a sheet's cells (jsonCells.ts).

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { normalizedTable, type NormalizeOptions } from "../../src/core/jsonNormalize.js";
import { jsonRecords } from "../../src/core/jsonRecords.js";
import { jsonCellValue, jsonSheetData } from "../../src/core/jsonCells.js";
import type { ImportLimits } from "../../src/core/importCellBudget.js";
import { jsonText, orderedJson, type JsonValue } from "../../src/core/orderedJson.js";
import { isRecord } from "../../src/engine/guards.js";

const DOTS: NormalizeOptions = { sep: ".", maxLevel: null };

interface RecordedCase {
  /** The records as JSON text, so their keys keep their written order. */
  records: string;
  sep: string;
  maxLevel: number | null;
  columns: string[];
  rows: unknown[][];
}

const isRecordedCase = (value: unknown): value is RecordedCase =>
  isRecord(value) &&
  typeof value["records"] === "string" &&
  typeof value["sep"] === "string" &&
  Array.isArray(value["columns"]) &&
  Array.isArray(value["rows"]);

function recordedCases(): RecordedCase[] {
  const recorded: unknown = JSON.parse(readFileSync(path.join(import.meta.dirname, "fixtures/json/pandas_normalize.json"), "utf8"));
  const cases = isRecord(recorded) && Array.isArray(recorded["cases"]) ? recorded["cases"] : [];
  return cases.filter(isRecordedCase);
}

/** A row as pandas leaves it: a missing key and null are both NaN, recorded as null; an object as plain JSON. */
const asPandas = (rows: (JsonValue | undefined)[][]): unknown[][] =>
  rows.map((row) => row.map((value): unknown => (value === undefined || value === null ? null : JSON.parse(jsonText(value)))));

describe("normalizedTable against pandas json_normalize", () => {
  const cases = recordedCases();
  it("reads every recorded case", () => {
    assert.ok(cases.length > 0);
  });
  it("gives pandas' columns, in pandas' order, and its values", () => {
    cases.forEach((recorded, index) => {
      const options = { sep: recorded.sep, maxLevel: typeof recorded.maxLevel === "number" ? recorded.maxLevel : null };
      const table = normalizedTable(jsonRecords(recorded.records, false), options);
      assert.deepEqual(table.columns, recorded.columns, `case ${index + 1}`);
      assert.deepEqual(asPandas(table.rows), recorded.rows, `case ${index + 1}`);
    });
  });
});

/** The table of the records written in `text`, its values as plain JSON for comparing. */
const tableOf = (text: string, options: NormalizeOptions = DOTS): { columns: string[]; rows: unknown[][] } => {
  const table = normalizedTable(jsonRecords(text, false), options);
  return { columns: table.columns, rows: asPandas(table.rows) };
};

describe("normalizedTable", () => {
  it("flattens the issue's records as pandas does", () => {
    assert.deepEqual(tableOf('[{"id":1,"user":{"name":"a","city":"X"},"tags":["p","q"]},{"id":2,"user":{"name":"b"}}]'), {
      columns: ["id", "tags", "user.name", "user.city"],
      rows: [
        [1, ["p", "q"], "a", "X"],
        [2, null, "b", null],
      ],
    });
  });
  it("keeps keys in written order, a number-like key too", () => {
    assert.deepEqual(tableOf('[{"b":1,"2024":2,"a":{"9":3,"x":4}}]').columns, ["b", "2024", "a.9", "a.x"]);
  });
  it("keeps objects past maxLevel as values, and flattens none at 0", () => {
    const text = '[{"a":{"b":{"c":1},"d":2},"e":3}]';
    assert.deepEqual(tableOf(text, { sep: ".", maxLevel: 1 }), { columns: ["e", "a.b", "a.d"], rows: [[3, { c: 1 }, 2]] });
    assert.deepEqual(tableOf(text, { sep: ".", maxLevel: 0 }), { columns: ["a", "e"], rows: [[{ b: { c: 1 }, d: 2 }, 3]] });
  });
  it("without maxLevel, writes a flattened name over a written one as pandas' simple path does", () => {
    assert.deepEqual(tableOf('[{"a":{"b":1},"a_b":{"c":2}}]', { sep: "_", maxLevel: null }), { columns: ["a_b", "a_b_c"], rows: [[1, 2]] });
    assert.deepEqual(tableOf('[{"a":{"b":{"c":1}},"a_b":{"c":2}}]', { sep: "_", maxLevel: null }), { columns: ["a_b_c"], rows: [[2]] });
    assert.deepEqual(tableOf('[{"a.b":5,"a":{"b":1}}]', { sep: ".", maxLevel: null }), { columns: ["a.b"], rows: [[1]] });
    assert.deepEqual(tableOf('[{"":{"b":1}}]', { sep: ".", maxLevel: null }).columns, ["b"]);
  });
  it("with maxLevel, refuses where pandas fails: a flattened name written over an object still to flatten", () => {
    assert.throws(
      () => tableOf('[{"a":{"b":1},"a_b":{"c":2}}]', { sep: "_", maxLevel: 5 }),
      /^Error: the flattened name "a_b" is also a key holding an object/,
    );
    assert.deepEqual(tableOf('[{"a":{"b":{"c":1}},"a_b":{"c":2}}]', { sep: "_", maxLevel: 5 }), { columns: ["a_b_c"], rows: [[2]] });
  });
  it("joins with the sep given", () => {
    assert.deepEqual(tableOf('{"a":{"b":1}}', { sep: "_", maxLevel: null }).columns, ["a_b"]);
  });
  it("gives a null record a row of blanks, and an empty object no column", () => {
    assert.deepEqual(tableOf('[null,{"a":{},"b":1}]'), { columns: ["b"], rows: [[null], [1]] });
  });
  it("gives no records no columns, and records giving no columns an empty row each, as pandas' (2, 0) frame", () => {
    assert.deepEqual(tableOf("[]"), { columns: [], rows: [] });
    assert.deepEqual(tableOf('[{},{"a":{}}]'), { columns: [], rows: [[], []] });
  });
  it("refuses a record that is not an object or null, as pandas does", () => {
    assert.throws(() => tableOf('[{"a":1},[1,2]]'), /^Error: record 2 is a list; each record must be an object \(or null\)$/);
    assert.throws(() => tableOf('["x"]'), /record 1 is a text/);
    assert.throws(() => tableOf("[3]"), /record 1 is a number/);
    assert.throws(() => tableOf("[true]"), /record 1 is a boolean/);
  });
});

describe("orderedJson", () => {
  it("keeps each object's keys in written order, nested and in lists", () => {
    const value = orderedJson('{"b":1,"1":[{"z":0,"0":1}],"a":{"10":2,"c":3}}');
    assert.equal(jsonText(value), '{"b":1,"1":[{"z":0,"0":1}],"a":{"10":2,"c":3}}');
  });
  it("reads keys and texts holding quotes, colons, backslashes and the mark it uses", () => {
    const text = String.raw`{"k\\":"v\":","\u0001x":"\":","":{"\"":1}}`;
    assert.deepEqual(JSON.parse(jsonText(orderedJson(text))), JSON.parse(text));
    const parsed = orderedJson(text);
    assert.ok(parsed instanceof Map);
    assert.deepEqual([...parsed.keys()], Object.keys(JSON.parse(text)));
  });
  it("keeps the last value of a repeated key at its first place, as Python does", () => {
    assert.equal(jsonText(orderedJson('{"a":1,"b":2,"a":3}')), '{"a":3,"b":2}');
  });
  it("reads values that are not objects as JSON.parse does", () => {
    ["1", '"x"', "true", "null", "[1,[2]]"].forEach((text) => assert.deepEqual(orderedJson(text), JSON.parse(text)));
  });
  it("throws JSON.parse's own error", () => {
    assert.throws(
      () => orderedJson('{"a":}'),
      (error: unknown) => error instanceof SyntaxError,
    );
  });
});

describe("jsonRecords", () => {
  it("reads a list of records, or one object as one record", () => {
    assert.deepEqual(jsonRecords('[{"a":1},{"a":2}]', false), [new Map([["a", 1]]), new Map([["a", 2]])]);
    assert.deepEqual(jsonRecords('\uFEFF{"a":1}', false), [new Map([["a", 1]])]);
    assert.deepEqual(jsonRecords("  ", false), []);
  });
  it("refuses a document that holds no records, and text that is not JSON", () => {
    assert.throws(() => jsonRecords("3", false), /must hold a list of records \(objects\), or one object; give lines: true for JSON Lines/);
    assert.throws(() => jsonRecords('{"a":1}\n{"a":2}', false), /^Error: The JSON is not valid JSON \(/);
  });
  it("reads JSON Lines a record per line, skipping blank lines, with any line ending", () => {
    assert.deepEqual(jsonRecords('{"a":1}\r\n\n{"a":2}\r{"a":3}\n', true).map(jsonText), ['{"a":1}', '{"a":2}', '{"a":3}']);
    assert.deepEqual(jsonRecords("", true), []);
  });
  it("names the line that is not JSON", () => {
    assert.throws(() => jsonRecords('{"id":1}\n\nnot json\n', true), /^Error: Line 3 is not valid JSON \(/);
  });
});

const cellsOnly = (cells: number): ImportLimits => ({ cells, rows: cells });

describe("jsonCellValue and jsonSheetData", () => {
  it("keeps numbers and logicals, keeps text as text, writes lists and objects as JSON text, and blanks null", () => {
    assert.equal(jsonCellValue(1.5), 1.5);
    assert.equal(jsonCellValue(false), false);
    assert.equal(jsonCellValue("East"), "East");
    assert.equal(jsonCellValue("15"), '="15"');
    assert.equal(jsonCellValue("=SUM(A1)"), '="=SUM(A1)"');
    assert.equal(jsonCellValue("'=x"), "'=x");
    assert.equal(jsonCellValue(["p", "q"]), '["p","q"]');
    assert.equal(jsonCellValue(orderedJson('{"c":1,"1":2}')), '{"c":1,"1":2}');
    assert.equal(jsonCellValue(null), null);
    assert.equal(jsonCellValue(undefined), null);
    assert.equal(jsonCellValue(""), null);
  });
  it("keeps the sheet within the row limit, the header counted", () => {
    const table = { columns: ["a"], rows: Array.from({ length: 10 }, (_, index) => [index]) };
    assert.equal(jsonSheetData(table, { cells: 100, rows: 4 }).keptRecords, 3);
    assert.equal(jsonSheetData(table, { cells: 100, rows: 4 }).data.length, 4);
  });
  it("puts the column names in row 1 and a row per record", () => {
    const loaded = jsonSheetData(
      {
        columns: ["id", "2024"],
        rows: [
          [1, ["x"]],
          [2, undefined],
        ],
      },
      cellsOnly(100),
    );
    assert.deepEqual(loaded.data, [
      [{ v: "id" }, { v: '="2024"' }],
      [{ v: 1 }, { v: '["x"]' }],
      [{ v: 2 }, null],
    ]);
    assert.equal(loaded.hasJsonText, true);
    assert.equal(loaded.keptRecords, 2);
  });
  it("cuts the records to the cell limit, the header counted", () => {
    const table = { columns: ["a", "b"], rows: Array.from({ length: 10 }, (_, index) => [index, index]) };
    assert.deepEqual(
      [jsonSheetData(table, cellsOnly(8)).keptRecords, jsonSheetData(table, cellsOnly(9)).keptRecords, jsonSheetData(table, cellsOnly(2)).keptRecords],
      [3, 3, 0],
    );
    assert.equal(jsonSheetData(table, cellsOnly(100)).keptRecords, 10);
  });
  it("refuses a header past the cell limit, and counts an empty row as one cell", () => {
    const wide = { columns: ["a", "b", "c"], rows: [[1, 2, 3]] };
    assert.throws(() => jsonSheetData(wide, cellsOnly(2)), /^Error: the records give 3 columns; a sheet takes at most 2 cells from JSON$/);
    assert.equal(jsonSheetData(wide, cellsOnly(3)).keptRecords, 0);
    assert.equal(jsonSheetData({ columns: [], rows: [[], [], []] }, cellsOnly(3)).keptRecords, 2);
  });
  it("gives no records the header alone, and no columns an empty row", () => {
    assert.deepEqual(jsonSheetData({ columns: [], rows: [] }, cellsOnly(100)).data, [[]]);
    assert.deepEqual(jsonSheetData({ columns: [], rows: [[], []] }, cellsOnly(100)).data, [[], [], []]);
  });
});
