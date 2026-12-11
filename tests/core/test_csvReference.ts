// The CSV reader and the import's typing against Python: rows csv.reader reads from texts csv.writer
// wrote (and from loose texts no writer would write), and the values of DataFrames written by
// to_csv(index=False). Regenerate with `python3 -I tests/tools/generate_csv_reference.py && yarn format`.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { CSV_DELIMITERS, parseCsv, type CsvDelimiter } from "../../src/core/csvParse.js";
import { csvSheetData } from "../../src/core/csvCells.js";
import { isRecord } from "../../src/engine/guards.js";

/** Limits no CSV here comes near. */
const NO_LIMITS = { cells: Number.POSITIVE_INFINITY, rows: Number.POSITIVE_INFINITY };

/** The recorded cases of a fixture file. */
function fixture(name: string): unknown {
  const recorded: unknown = JSON.parse(readFileSync(path.join(import.meta.dirname, "fixtures/csv", name), "utf8"));
  assert.ok(isRecord(recorded));
  return recorded["cases"];
}

const isDelimiter = (value: unknown): value is CsvDelimiter => CSV_DELIMITERS.some((delimiter) => delimiter === value);
const isStringRows = (value: unknown): value is string[][] =>
  Array.isArray(value) && value.every((row) => Array.isArray(row) && row.every((field) => typeof field === "string"));

interface ReaderCase {
  name: string;
  delimiter: CsvDelimiter;
  text: string;
  rows: string[][];
}

function readerCases(): ReaderCase[] {
  const cases = fixture("csv_reader_cases.json");
  assert.ok(Array.isArray(cases) && cases.length > 0);
  return cases.map((entry: unknown) => {
    assert.ok(isRecord(entry) && typeof entry["name"] === "string" && typeof entry["text"] === "string");
    const { delimiter, rows } = entry;
    assert.ok(isDelimiter(delimiter) && isStringRows(rows));
    return { name: entry["name"], delimiter, text: entry["text"], rows };
  });
}

describe("parseCsv reads what Python's csv.reader reads", () => {
  const cases = readerCases();
  it(`on every recorded text (${cases.length})`, () => {
    cases.forEach(({ name, delimiter, text, rows }) => assert.deepEqual(parseCsv(text, delimiter).rows, rows, name));
  });
  it("including loose texts with unbalanced quotes", () => {
    assert.ok(cases.some(({ name, text }) => name.startsWith("loose") && parseCsv(text, ",").unclosedQuoteLine !== null));
  });
});

type FrameValue = string | number | boolean | null;
const isFrameValue = (value: unknown): value is FrameValue => value === null || ["string", "number", "boolean"].includes(typeof value);

function frameCases(): { name: string; text: string; values: FrameValue[][] }[] {
  const cases = fixture("pandas_frames.json");
  assert.ok(Array.isArray(cases) && cases.length > 0);
  return cases.map((entry: unknown) => {
    assert.ok(isRecord(entry) && typeof entry["name"] === "string" && typeof entry["text"] === "string" && Array.isArray(entry["values"]));
    const values = entry["values"].map((row: unknown) => {
      assert.ok(Array.isArray(row) && row.every(isFrameValue));
      return row.filter(isFrameValue);
    });
    return { name: entry["name"], text: entry["text"], values };
  });
}

const cellValue = (cell: { v: unknown } | null): unknown => (cell === null ? null : cell.v);

describe("a CSV written by pandas DataFrame.to_csv(index=False) imports as the frame's values", () => {
  frameCases().forEach(({ name, text, values }) => {
    it(name, () => {
      const imported = csvSheetData(parseCsv(text, ",").rows, NO_LIMITS).data.map((row) => row.map(cellValue));
      assert.deepEqual(imported, values);
    });
  });
});
