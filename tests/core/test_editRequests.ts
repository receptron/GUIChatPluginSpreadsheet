// Reading the edits of a tool call: each op's shape, and a line for every entry that cannot be read.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { EDITS_LIMIT, readEdits } from "../../src/core/editRequests.js";
import { TOOL_DEFINITION } from "../../src/core/definition.js";

describe("readEdits: readable edits", () => {
  it("reads every op into its edit", () => {
    const read = readEdits([
      { op: "set", cell: "Data!B2", v: 5, f: "0%" },
      { op: "set", cell: "B3", f: "0.0" },
      { op: "setRows", cell: "A1", rows: [[1, null, { v: "=A1" }], [], [{ f: "@" }, true]] },
      { op: "clear", range: "A1:B2" },
      { op: "appendRows", sheet: "Data", rows: [["x"]] },
      { op: "addSheet", name: "Q2" },
      { op: "addSheet", name: "Q3", rows: [[0]] },
      { op: "renameSheet", sheet: "Q2", name: "Q4" },
      { op: "deleteSheet", sheet: "Q4" },
    ]);
    assert.deepEqual(read.problems, []);
    assert.deepEqual(read.requests, [
      { op: "set", cell: "Data!B2", write: { v: 5, f: "0%" } },
      { op: "set", cell: "B3", write: { f: "0.0" } },
      { op: "setRows", cell: "A1", rows: [[{ v: 1 }, null, { v: "=A1" }], [], [{ f: "@" }, { v: true }]] },
      { op: "clear", range: "A1:B2" },
      { op: "appendRows", sheet: "Data", rows: [[{ v: "x" }]] },
      { op: "addSheet", name: "Q2", rows: [] },
      { op: "addSheet", name: "Q3", rows: [[{ v: 0 }]] },
      { op: "renameSheet", sheet: "Q2", name: "Q4" },
      { op: "deleteSheet", sheet: "Q4" },
    ]);
  });

  it("reads a hole in a row as a cell left as it is", () => {
    const row: unknown[] = [1, undefined, 3];
    delete row[1];
    assert.deepEqual(readEdits([{ op: "setRows", cell: "A1", rows: [row] }]).requests, [{ op: "setRows", cell: "A1", rows: [[{ v: 1 }, null, { v: 3 }]] }]);
  });

  it("reads a style as written, alone or beside a value, in a set and in a row", () => {
    const style = { bold: true, fill: "teal" };
    assert.deepEqual(readEdits([{ op: "set", cell: "A1", s: style }]).requests, [{ op: "set", cell: "A1", write: { s: style } }]);
    assert.deepEqual(readEdits([{ op: "setRows", cell: "A1", rows: [[{ v: 1, s: "bold" }]] }]).requests, [
      { op: "setRows", cell: "A1", rows: [[{ v: 1, s: "bold" }]] },
    ]);
  });

  it("refuses fields an op does not take, naming them and what the op reads", () => {
    const read = readEdits([{ op: "clear", range: "A1", v: 3, rows: "x" }]);
    assert.deepEqual(read.requests, []);
    assert.deepEqual(read.problems, ['edit 1 (clear): "v", "rows" are not fields of clear, which reads op, range.']);
  });
});

describe("readEdits: what cannot be read", () => {
  const whole: [string, unknown, RegExp][] = [
    ["missing", undefined, /"edits" is missing/],
    ["null", null, /"edits" is missing/],
    ["an object", { op: "set" }, /must be a list of edits, not an object/],
    ["text", "set B2", /must be a list of edits, not the text/],
    ["empty", [], /"edits" is empty/],
  ];
  whole.forEach(([label, raw, expected]) => {
    it(`answers edits that are ${label}`, () => {
      const read = readEdits(raw);
      assert.deepEqual(read.requests, []);
      assert.equal(read.problems.length, 1);
      assert.match(read.problems[0] ?? "", expected);
    });
  });

  const entries: [string, unknown, RegExp][] = [
    ["not an object", 5, /^edit 1 is the number 5, not an object/],
    ["a list", [], /^edit 1 is a list/],
    ["without op", { cell: "A1" }, /"op" is missing, not one of set, setRows/],
    ["an unknown op", { op: "insertRow" }, /"op" is the text "insertRow"/],
    ["insertColumns without a range", { op: "insertColumns" }, /^edit 1 \(insertColumns\): "range" is missing, not text\.$/],
    [
      "insertColumns with a sheet instead of a range",
      { op: "insertColumns", sheet: "Data" },
      /^edit 1 \(insertColumns\): "sheet" is not a field of insertColumns, which reads op, range; "range" is missing, not text\.$/,
    ],
    ["an op inherited from Object", { op: "toString" }, /"op" is the text "toString"/],
    ["set without a cell", { op: "set", v: 1 }, /^edit 1 \(set\): "cell" is missing, not text\.$/],
    ["set without v or f", { op: "set", cell: "A1" }, /none of "v", "f" or "s"/],
    ["set with v null", { op: "set", cell: "A1", v: null }, /"v" is null, not text, a finite number or true\/false \(write "" to blank a cell\)/],
    ["set with an object v", { op: "set", cell: "A1", v: { x: 1 } }, /"v" is an object/],
    ["set with NaN", { op: "set", cell: "A1", v: Number.NaN }, /"v" is the number NaN/],
    ["set with Infinity", { op: "set", cell: "A1", v: Number.POSITIVE_INFINITY }, /"v" is the number Infinity/],
    ["set with a number format", { op: "set", cell: "A1", f: 2 }, /"f" is the number 2, not a format code/],
    ["setRows without rows", { op: "setRows", cell: "A1" }, /"rows" is missing, not a list of rows/],
    ["setRows with empty rows", { op: "setRows", cell: "A1", rows: [] }, /"rows" is empty/],
    ["setRows with a row that is a value", { op: "setRows", cell: "A1", rows: [1] }, /row 1 of "rows" is the number 1, not a list of cells/],
    ["setRows with a bad cell", { op: "setRows", cell: "A1", rows: [[1], [2, { v: [] }]] }, /entry 2 of row 2 cannot be written: "v" is a list/],
    ["setRows with an empty cell object", { op: "setRows", cell: "A1", rows: [[{}]] }, /entry 1 of row 1 cannot be written: it has none of/],
    ["appendRows without sheet", { op: "appendRows", rows: [[1]] }, /"sheet" is missing/],
    ["addSheet with rows that are text", { op: "addSheet", name: "N", rows: "a,b" }, /"rows" is the text "a,b"/],
    ["renameSheet without a new name", { op: "renameSheet", sheet: "A" }, /"name" is missing/],
    ["deleteSheet with a number", { op: "deleteSheet", sheet: 2 }, /"sheet" is the number 2/],
  ];
  entries.forEach(([label, entry, expected]) => {
    it(`answers an entry ${label}`, () => {
      const read = readEdits([entry]);
      assert.deepEqual(read.requests, []);
      assert.equal(read.problems.length, 1, read.problems.join(" | "));
      assert.match(read.problems[0] ?? "", expected);
    });
  });

  it("names every unreadable entry and keeps the readable ones", () => {
    const read = readEdits([{ op: "set", cell: "A1", v: 1 }, null, { op: "nope" }, { op: "clear", range: "B1" }]);
    assert.equal(read.requests.length, 2);
    assert.deepEqual(
      read.problems.map((line) => line.slice(0, "edit 2".length)),
      ["edit 2", "edit 3"],
    );
  });

  it("lists every wrong field of one entry", () => {
    assert.match(readEdits([{ op: "renameSheet" }]).problems[0] ?? "", /"sheet" is missing, not text; "name" is missing, not text/);
  });

  it('reads "s": null as a write, which the schema allows, to remove a style', () => {
    assert.deepEqual(readEdits([{ op: "set", cell: "A1", s: null }]).problems, []);
    assert.match(JSON.stringify(TOOL_DEFINITION.parameters?.properties["edits"]), /"s":\{"oneOf":\[.*\{"type":"null"/);
  });

  it("refuses a list longer than the limit with one problem, reading none of it, and takes one at the limit", () => {
    const sparse: unknown[] = [];
    sparse.length = EDITS_LIMIT + 1;
    assert.deepEqual(readEdits(sparse), {
      requests: [],
      problems: [`"edits" has ${EDITS_LIMIT + 1} edits, more than ${EDITS_LIMIT}: write a block of cells as one setRows.`],
    });
    const atLimit = Array.from({ length: EDITS_LIMIT }, () => ({ op: "clear", range: "A1" }));
    assert.deepEqual(readEdits(atLimit).problems, []);
    assert.equal(readEdits(atLimit).requests.length, EDITS_LIMIT);
  });
});
