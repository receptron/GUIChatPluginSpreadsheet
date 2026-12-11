// A tool call's sheets loaded from JSON or JSON Lines (`json: { file | text, lines, sep, maxLevel }`): what they
// become, what the reply says about them, and the calls it refuses, through the tool's entry point.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { pluginCore } from "../../src/core/plugin.js";
import { sheetsFromJson } from "../../src/core/jsonImport.js";
import { MAX_IMPORTED_ROWS } from "../../src/core/importCellBudget.js";
import { isArtifactsJsonPath } from "../../src/core/paths.js";
import { calculatedValues } from "../../src/core/shownTexts.js";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.js";
import type { SpreadsheetArgs, SpreadsheetSheet } from "../../src/core/types.js";
import { hostContext, memoryFiles } from "./memoryFiles.js";

const EVENTS = '{"id":1,"user":{"name":"a","city":"X"},"tags":["p","q"]}\n{"id":2,"user":{"name":"b"}}\n';

const created = async (files: ReturnType<typeof memoryFiles>, sheets: SpreadsheetArgs["sheets"]): Promise<{ message: string; sheets: SpreadsheetSheet[] }> => {
  const result = await pluginCore.execute(hostContext(files), { title: "Events", sheets });
  const saved = [...files.store.entries()].find(([key]) => key.startsWith("spreadsheets/"))?.[1] ?? "[]";
  return { message: result.message ?? "", sheets: JSON.parse(saved) };
};

const failure = async (run: () => Promise<unknown>): Promise<string> => {
  try {
    await run();
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  return "";
};

describe("a sheet loaded from JSON Lines", () => {
  it("loads one row per record under the flattened column names, as pandas json_normalize gives them", async () => {
    const files = memoryFiles({ "data/events.jsonl": EVENTS });
    const { message, sheets } = await created(files, [{ name: "Events", json: { file: "artifacts/data/events.jsonl" } }]);
    assert.deepEqual(calculatedValues(sheets, 0, NO_CUSTOM_FUNCTIONS), [
      ["id", "tags", "user.name", "user.city"],
      [1, '["p","q"]', "a", "X"],
      [2, null, "b", null],
    ]);
    assert.match(
      message,
      /Sheet "Events" was loaded from JSON Lines: 2 records, 4 columns, row 1 holding the column names \(nested keys joined with "\."\)\. Lists, and objects past the levels flattened, are kept as their JSON text\./,
    );
  });
  it("lets formulas on other sheets read the loaded cells", async () => {
    const files = memoryFiles({ "data/e.ndjson": EVENTS });
    const { sheets } = await created(files, [
      { name: "Events", json: { file: "artifacts/data/e.ndjson" } },
      { name: "Sum", data: [[{ v: "=SUM(Events!A2:A3)" }, { v: "=COUNTA(Events!C2:C3)" }]] },
    ]);
    assert.deepEqual(calculatedValues(sheets, 1, NO_CUSTOM_FUNCTIONS), [[3, 2]]);
  });
  it("names the line that is not JSON, and the sheet", async () => {
    const files = memoryFiles({ "data/bad.jsonl": '{"id":1}\nnot json\n' });
    const problem = await failure(() => created(files, [{ name: "Bad", json: { file: "artifacts/data/bad.jsonl" } }]));
    assert.match(problem, /^Sheet "Bad": Line 2 is not valid JSON \(/);
  });
});

describe("a sheet loaded from JSON", () => {
  it("reads a .json file's list of records, with the sep and maxLevel given", async () => {
    const files = memoryFiles({ "data/a.json": '[{"a":{"b":{"c":1}},"d":"007"}]' });
    const { sheets } = await created(files, [{ name: "A", json: { file: "artifacts/data/a.json", sep: "_", maxLevel: 1 } }]);
    assert.deepEqual(calculatedValues(sheets, 0, NO_CUSTOM_FUNCTIONS), [
      ["d", "a_b"],
      ["007", '{"c":1}'],
    ]);
  });
  it("reads text given in the call, and JSON Lines text with lines", async () => {
    const { sheets } = await sheetsFromJson(
      [
        { name: "T", json: { text: '{"x":1}' } },
        { name: "L", json: { text: '{"x":1}\n{"x":2}', lines: true } },
      ],
      null,
    );
    assert.deepEqual(sheets, [
      { name: "T", data: [[{ v: "x" }], [{ v: 1 }]] },
      { name: "L", data: [[{ v: "x" }], [{ v: 1 }], [{ v: 2 }]] },
    ]);
  });
  it("cuts the records at the row limit and says so", async () => {
    const records = Array.from({ length: MAX_IMPORTED_ROWS }, (_, index) => ({ n: index }));
    const { sheets, note } = await sheetsFromJson([{ name: "Big", json: { text: JSON.stringify(records) } }], null);
    const [sheet] = sheets;
    assert.ok(sheet !== null && typeof sheet === "object" && "data" in sheet && Array.isArray(sheet.data));
    assert.equal(sheet.data.length, MAX_IMPORTED_ROWS);
    assert.match(note, new RegExp(`Only the first ${MAX_IMPORTED_ROWS - 1} of ${MAX_IMPORTED_ROWS} records were loaded`));
  });
  it("passes on sheets without json as they are", async () => {
    const plain = { name: "P", data: [[1]] };
    assert.deepEqual(await sheetsFromJson([plain, "junk", null], null), { sheets: [plain, "junk", null], note: "" });
  });
});

const refused = async (json: unknown, extra: Record<string, unknown> = {}, files = memoryFiles()): Promise<string> =>
  failure(() => sheetsFromJson([{ name: "S", json, ...extra }], files));

describe("a json sheet refused", () => {
  it("with data or csv beside it, or not an object", async () => {
    assert.match(await refused({ text: "[]" }, { data: [[1]] }), /^Sheet "S": give one of data, csv and json$/);
    assert.match(await refused({ text: "[]" }, { csv: { text: "a" } }), /give one of data, csv and json/);
    assert.match(await refused("x"), /json must be \{"file": /);
  });
  it("with both or neither of file and text, a key it does not take, or a wrong option", async () => {
    assert.match(await refused({ file: "artifacts/a.json", text: "[]" }), /exactly one of file and text/);
    assert.match(await refused({}), /exactly one of file and text/);
    assert.match(await refused({ file: 123, text: "[]" }), /exactly one of file and text/);
    assert.match(await refused({ file: "artifacts/a.json", text: 123 }), /exactly one of file and text/);
    assert.match(await refused({ text: null }), /exactly one of file and text/);
    assert.match(await refused({ text: "[]", recordPath: "x" }), /not recordPath/);
    assert.match(await refused({ text: "[]", lines: "yes" }), /json.lines must be true/);
    assert.match(await refused({ text: "[]", sep: "" }), /json.sep must be a non-empty text/);
    assert.match(await refused({ text: "[]", maxLevel: -1 }), /json.maxLevel must be a whole number of at least 0/);
    assert.match(await refused({ text: "[]", maxLevel: 1.5 }), /json.maxLevel/);
  });
  it("with a file outside artifacts/, of another type, missing, or without files.artifacts", async () => {
    assert.match(await refused({ file: "artifacts/../a.json" }), /must be a \.json, \.jsonl or \.ndjson file under artifacts\//);
    assert.match(await refused({ file: "artifacts/a.csv" }), /must be a \.json, \.jsonl or \.ndjson file/);
    assert.match(await refused({ file: "artifacts/none.json" }), /json.file "artifacts\/none.json" does not exist/);
    assert.match(await failure(() => sheetsFromJson([{ name: "S", json: { file: "artifacts/a.json" } }], null)), /does not provide files.artifacts/);
  });
  it("with records that are not objects", async () => {
    assert.match(await refused({ text: "[1]" }), /^Sheet "S": record 1 is a number; each record must be an object \(or null\)$/);
    assert.match(await refused({ text: '"x"' }), /must hold a list of records/);
  });
  it("with a file past the size limit, before reading it", async () => {
    const files = memoryFiles({ "big.json": "[]" });
    const sized = { ...files, stat: async () => ({ mtimeMs: 0, size: Number.MAX_SAFE_INTEGER }) };
    assert.match(await refused({ file: "artifacts/big.json" }, {}, sized), /a JSON import reads at most/);
  });
});

describe("isArtifactsJsonPath", () => {
  it("takes .json, .jsonl and .ndjson under artifacts/ without traversal", () => {
    ["artifacts/a.json", "artifacts/d/a.JSONL", "artifacts/a.ndjson"].forEach((file) => assert.equal(isArtifactsJsonPath(file), true, file));
    ["a.json", "artifacts/../a.json", "artifacts//a.json", "artifacts\\a.json", "artifacts/a.json5", "artifacts/a.csv"].forEach((file) =>
      assert.equal(isArtifactsJsonPath(file), false, file),
    );
  });
});
