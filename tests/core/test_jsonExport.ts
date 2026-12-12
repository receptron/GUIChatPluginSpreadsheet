// A sheet written as JSON or JSON Lines by a call's `export`: generated tables written byte for byte as pandas 3.1.2
// to_json(orient="records") writes them (fixtures/json-export, from tests/tools/generate_json_export_reference.py), the
// number and text rules in both directions, the sheet's values, refusals writing nothing, and generated sheets read back
// by the plugin's own JSON loader. Rerun the generated sheets with JSON_EXPORT_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { FileOps } from "gui-chat-protocol";
import { jsonNumber, jsonRecordsText, jsonString, type JsonExportValue } from "../../src/core/jsonExport.ts";
import { epochMilliseconds, jsonExportValue, jsonFileText } from "../../src/vue/sheetJson.ts";
import { sheetsFromJson } from "../../src/core/jsonImport.ts";
import { calculatedValues } from "../../src/core/shownTexts.ts";
import { pluginCore } from "../../src/core/plugin.ts";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.ts";
import { isRecord } from "../../src/engine/guards.ts";
import { DIV_ZERO_ERROR } from "../../src/engine/spreadsheet-errors.ts";
import type { SpreadsheetArgs, SpreadsheetEditArgs, SpreadsheetSheet } from "../../src/core/types.ts";
import { bytesFiles, filesContext } from "./xlsxBooks.ts";
import { forTrials, type Random } from "../engine/seededRandom.ts";

interface ToJsonCase {
  keys: string[];
  rows: unknown[][];
  records: string;
  lines: string;
}

const isToJsonCase = (value: unknown): value is ToJsonCase =>
  isRecord(value) && Array.isArray(value["keys"]) && Array.isArray(value["rows"]) && typeof value["records"] === "string" && typeof value["lines"] === "string";

const fixture: unknown = JSON.parse(readFileSync(new URL("./fixtures/json-export/pandas_to_json.json", import.meta.url), "utf8"));
const CASES = isRecord(fixture) && Array.isArray(fixture["cases"]) ? fixture["cases"].filter(isToJsonCase) : [];

const SPECIAL_NUMBERS: Readonly<Record<string, number>> = { nan: Number.NaN, inf: Number.POSITIVE_INFINITY, "-inf": Number.NEGATIVE_INFINITY };

/** A fixture's typed value as the export takes it: a date already as its milliseconds since 1970. */
function exportValueOf(stored: unknown): JsonExportValue {
  if (!isRecord(stored)) return null;
  const [kind, value] = Object.entries(stored)[0] ?? ["", null];
  if (kind === "f" && typeof value === "string") return SPECIAL_NUMBERS[value] ?? null;
  if (typeof value === "number" || typeof value === "string" || typeof value === "boolean") return value;
  return null;
}

describe("tables written as pandas to_json writes them", () => {
  it("writes every generated table byte for byte, as records and as JSON Lines", () => {
    assert.ok(CASES.length > 0);
    CASES.forEach((entry, index) => {
      const table = { keys: entry.keys, rows: entry.rows.map((row) => row.map(exportValueOf)) };
      assert.equal(jsonRecordsText(table, false), entry.records, `case ${index}`);
      assert.equal(jsonRecordsText(table, true), entry.lines, `case ${index}`);
    });
  });
});

describe("jsonNumber", () => {
  it("writes each of ujson's forms at double_precision 10", () => {
    const written: [number, string][] = [
      [3, "3"],
      [-0, "0"],
      [1 / 3, "0.3333333333"],
      [123456.78901234567, "123456.7890123457"],
      [12345678.12345679, "12345678.1234567892"],
      [1e16, "10000000000000000.0"],
      [9999999999999998, "9999999999999998.0"],
      [1000000000000000.25, "1000000000000000.25"],
      [1e-10, "0.0000000001"],
      [1e-11, "0.0"],
      [-1e-11, "-0.0"],
      [1e-15, "0.0"],
      [5e-11, "0.0000000001"],
      [1.5e-10, "0.0000000002"],
      [2.5e-10, "0.0000000002"],
      [3.5e-10, "0.0000000004"],
      [0.99999999999, "1.0"],
      [5e-16, "5e-16"],
      [-5e-16, "-5e-16"],
      [5e-324, "4.940656458e-324"],
      [1.2345678901234566e17, "1.23456789e+17"],
      [-1e17, "-1e+17"],
      [100000000050000000, "1e+17"],
      [100000000150000000, "1.000000002e+17"],
      [1e21, "1e+21"],
      [1.7976931348623157e308, "1.797693135e+308"],
      [Number.NaN, "null"],
      [Number.NEGATIVE_INFINITY, "null"],
    ];
    written.forEach(([value, text]) => assert.equal(jsonNumber(value), text, String(value)));
  });
});

describe("jsonString and jsonRecordsText", () => {
  it("escapes as force_ascii does, slashes included, and leaves DEL and other ASCII as written", () => {
    assert.equal(jsonString('é/</x>  "q"\n\t\u0001😀'), '"\\u00e9\\/<\\/x>\\u2028 \\"q\\"\\n\\t\\u0001\\ud83d\\ude00"');
    assert.equal(jsonString("\b\f\r\u007f<&'\u001f\u0080"), '"\\b\\f\\r\u007f<&\'\\u001f\\u0080"');
    assert.equal(jsonString(""), '""');
  });
  it("writes no records as [] and as one line feed, as pandas does, and a missing value as null", () => {
    assert.equal(jsonRecordsText({ keys: ["a"], rows: [] }, false), "[]");
    assert.equal(jsonRecordsText({ keys: ["a"], rows: [] }, true), "\n");
    assert.equal(jsonRecordsText({ keys: ["a", "b"], rows: [[true], [null, "x"]] }, true), '{"a":true,"b":null}\n{"a":null,"b":"x"}\n');
  });
});

describe("a sheet's values as the export writes them", () => {
  it("writes a date as its milliseconds since 1970, to the millisecond, reading 1900 as Excel does", () => {
    assert.equal(epochMilliseconds(25569), 0);
    assert.equal(epochMilliseconds(45306.5), Date.UTC(2024, 0, 15, 12));
    assert.equal(epochMilliseconds(1), Date.UTC(1900, 0, 1));
    assert.equal(epochMilliseconds(61), Date.UTC(1900, 2, 1));
    assert.equal(jsonExportValue(45306, "yyyy-mm-dd"), Date.UTC(2024, 0, 15));
    assert.equal(jsonExportValue(45306, "0.00"), 45306);
    assert.equal(jsonExportValue(-1, "yyyy-mm-dd"), -1);
  });
  it("writes text, logicals and errors as data, and a blank, empty text or a number that is not finite as null", () => {
    assert.equal(jsonExportValue("=x", undefined), "=x");
    assert.equal(jsonExportValue(false, undefined), false);
    assert.equal(jsonExportValue(DIV_ZERO_ERROR, undefined), "#DIV/0!");
    [null, undefined, "", Number.NaN, Number.POSITIVE_INFINITY].forEach((value) => assert.equal(jsonExportValue(value, undefined), null, String(value)));
  });
});

const DOWNLOAD = { customFunctions: NO_CUSTOM_FUNCTIONS, preferDDMMYYYY: false, filters: [] };

type CallArgs = Omit<SpreadsheetArgs, "title"> | Omit<SpreadsheetEditArgs, "title">;
const call = async (files: FileOps, args: CallArgs): Promise<string> => (await pluginCore.execute(filesContext(files), { title: "T", ...args })).message ?? "";
const refusal = async (run: () => Promise<unknown>): Promise<string> => {
  try {
    await run();
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  return "";
};
const text = (bytes: Uint8Array | undefined): string => new TextDecoder().decode(bytes);

const SALES: SpreadsheetSheet[] = [
  {
    name: "Sales",
    data: [
      [{ v: "Region" }, { v: "Day" }, { v: "Amount" }, { v: "Share" }],
      [{ v: "East" }, { v: 45306, f: "yyyy-mm-dd" }, { v: 1200.5 }, { v: "=C2/SUM(C2:C3)" }],
      [{ v: "a/b" }, null, { v: 300 }, { v: "=1/0" }],
    ],
  },
];

describe("export to a .json, .jsonl or .ndjson file", () => {
  it("writes one sheet's records, formulas as their values, and names the file", async () => {
    const files = bytesFiles();
    const message = await call(files, {
      sheets: SALES,
      export: [{ file: "artifacts/out/sales.json" }, { file: "artifacts/out/sales.jsonl", sheet: "sales" }, { file: "artifacts/out/s.ndjson" }],
    });
    const day = Date.UTC(2024, 0, 15);
    assert.equal(
      text(files.store.get("out/sales.json")),
      `[{"Region":"East","Day":${day},"Amount":1200.5,"Share":0.8000666445},{"Region":"a\\/b","Day":null,"Amount":300,"Share":"#DIV\\/0!"}]`,
    );
    assert.equal(
      text(files.store.get("out/sales.jsonl")),
      `{"Region":"East","Day":${day},"Amount":1200.5,"Share":0.8000666445}\n{"Region":"a\\/b","Day":null,"Amount":300,"Share":"#DIV\\/0!"}\n`,
    );
    assert.deepEqual(files.store.get("out/s.ndjson"), files.store.get("out/sales.jsonl"));
    assert.match(
      message,
      / Wrote artifacts\/out\/sales.json \(sheet "Sales"\); artifacts\/out\/sales.jsonl \(sheet "Sales"\); artifacts\/out\/s.ndjson \(sheet "Sales"\)\.$/,
    );
  });
  it("refuses a blank or repeated name in row 1, writing nothing, the workbook included", async () => {
    const files = bytesFiles();
    const blank: SpreadsheetSheet[] = [{ name: "S", data: [[{ v: "a" }, null, { v: "c" }], [{ v: 1 }]] }];
    assert.match(
      await refusal(() => call(files, { sheets: blank, export: [{ file: "artifacts/a.csv" }, { file: "artifacts/s.json" }] })),
      /^export "artifacts\/s.json": row 1 has no name for column B; a JSON export takes row 1's values as the keys/,
    );
    const repeated: SpreadsheetSheet[] = [{ name: "S", data: [[{ v: "a" }, { v: '="a"' }]] }];
    assert.match(await refusal(() => call(files, { sheets: repeated, export: [{ file: "artifacts/s.jsonl" }] })), /row 1 names "a" for more than one column/);
    assert.equal(files.store.size, 0);
  });
  it("leaves a saved workbook as it was when the edited sheet cannot be written as JSON", async () => {
    const files = bytesFiles();
    const path = "artifacts/spreadsheets/2026/12/00112233445566bb.json";
    const relPath = path.slice("artifacts/".length);
    await files.write(relPath, JSON.stringify(SALES));
    const before = text(files.store.get(relPath));
    const problem = await refusal(() => call(files, { path, edits: [{ op: "set", cell: "Sales!B1", v: "Region" }], export: [{ file: "artifacts/s.json" }] }));
    assert.match(problem, /row 1 names "Region" for more than one column/);
    assert.equal(text(files.store.get(relPath)), before);
    assert.deepEqual([...files.store.keys()], [relPath]);
  });
  it("refuses a JSON file in artifacts/spreadsheets/, where saved workbooks are kept", async () => {
    const files = bytesFiles();
    assert.match(await refusal(() => call(files, { sheets: SALES, export: [{ file: "artifacts/Spreadsheets/x.json" }] })), /not in artifacts\/spreadsheets\//);
    assert.equal(files.store.size, 0);
  });
});

const JSON_EXPORT_SEED = Number(process.env["JSON_EXPORT_SEED"] ?? Date.now() % 1_000_000);
const ROUND_TRIPS = 60;
// No name a sheet reads as a number ("2024"), which comes back as the text it was written as.
const KEYS = ["id", "name", "a/b", "ünï", "東京", 'q"', "x y"];
const WORDS = ["East", "007", "TRUE", "line\nbreak", "  padded ", "😀", "\u0001", "x=y"];
const EXACT_STEPS = 1024;
const SPREAD = 1_000_000;

const pickOf = <T>(random: Random, items: readonly T[]): T | undefined => items[Math.floor(random() * items.length)];

/** A value JSON writes exactly and the loader reads back as itself: a number on a grid of 1/1024, a logical, a text, a blank. */
function roundTripCell(random: Random): SpreadsheetSheet["data"][number][number] {
  const kind = Math.floor(random() * 4);
  if (kind === 0) return { v: Math.round((random() - 0.5) * SPREAD * EXACT_STEPS) / EXACT_STEPS };
  if (kind === 1) return { v: random() < 0.5 };
  if (kind === 2) return { v: pickOf(random, WORDS) ?? "" };
  return null;
}

/** A sheet of distinct names in row 1 and records below, the last holding a value: blank rows at the end are no
 *  records, and with none the file has no keys to read back. */
function roundTripSheet(random: Random): SpreadsheetSheet {
  const keys = KEYS.filter(() => random() < 0.5);
  const names = keys.length === 0 ? ["only"] : keys;
  const rows = Array.from({ length: 1 + Math.floor(random() * 4) }, () => names.map(() => roundTripCell(random)));
  const last = rows.at(-1) ?? [];
  last[0] = last[0] ?? { v: "East" };
  return { name: "S", data: [names.map((name) => ({ v: name })), ...rows] };
}

const blankAsNull = (rows: unknown[][]): unknown[][] => rows.map((row) => row.map((value) => (value === "" || value === undefined ? null : value)));

describe(`generated sheets through a JSON Lines export and back (seed ${JSON_EXPORT_SEED})`, () => {
  it("read back by the json loader as the same values", async () => {
    console.log(`JSON_EXPORT_SEED=${JSON_EXPORT_SEED}`);
    const sheets: SpreadsheetSheet[] = [];
    forTrials(JSON_EXPORT_SEED, ROUND_TRIPS, (random) => sheets.push(roundTripSheet(random)));
    await sheets.reduce(async (done, sheet, trial) => {
      await done;
      const written = jsonFileText([sheet], 0, DOWNLOAD, trial % 2 === 0) ?? "";
      const { sheets: back } = await sheetsFromJson([{ name: "S", json: { text: written, lines: trial % 2 === 0 } }], null);
      const loaded = back.filter((entry): entry is SpreadsheetSheet => isRecord(entry) && Array.isArray(entry["data"]));
      const context = `seed ${JSON_EXPORT_SEED} trial ${trial}: ${written}`;
      assert.deepEqual(blankAsNull(calculatedValues(loaded, 0, NO_CUSTOM_FUNCTIONS)), blankAsNull(calculatedValues([sheet], 0, NO_CUSTOM_FUNCTIONS)), context);
    }, Promise.resolve());
  });
});
