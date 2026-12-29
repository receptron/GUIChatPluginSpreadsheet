// A tool call's sheets loaded from CSV or TSV (`csv: { file | text, delimiter }`): what they become,
// what the reply says about them, and the calls it refuses.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { MAX_CSV_MB, sheetsFromCsv } from "../../src/core/csvImport.js";
import { MAX_IMPORTED_CELLS, MAX_IMPORTED_ROWS } from "../../src/core/importCellBudget.js";
import { isArtifactsCsvPath } from "../../src/core/paths.js";
import { executeSpreadsheet } from "../../src/core/plugin.js";
import { isRecord } from "agentcalc/internal/guards";
import { hostContext, memoryFiles } from "./memoryFiles.js";

/** More rows than `Math.max(...rows)` takes before the call stack overflows. */
const TALL_ROWS = 200_000;
const WIDE_COLUMNS = 10;
const SALES = "Region,Units,Code\r\nEast,120,007\r\nWest,95,010\r\n";

describe("sheetsFromCsv", () => {
  it("fills a sheet from its csv text and drops the csv key", async () => {
    const { sheets, note } = await sheetsFromCsv([{ name: "Sales", csv: { text: SALES }, functions: [] }], null);
    assert.deepEqual(sheets, [
      {
        name: "Sales",
        functions: [],
        data: [
          [{ v: "Region" }, { v: "Units" }, { v: "Code" }],
          [{ v: "East" }, { v: 120 }, { v: "007" }],
          [{ v: "West" }, { v: 95 }, { v: "010" }],
        ],
      },
    ]);
    assert.match(note, /Sheet "Sales" was loaded from CSV \(comma-separated\): 3 rows, 3 columns/);
  });
  it("reads a file under artifacts/ through files.artifacts, a .tsv file as tab-separated", async () => {
    const files = memoryFiles({ "data/a.csv": SALES, "data/b.tsv": "x,y,z\t1\n" });
    const { sheets } = await sheetsFromCsv(
      [
        { name: "A", csv: { file: "artifacts/data/a.csv" } },
        { name: "B", csv: { file: "artifacts/data/b.tsv" } },
      ],
      files,
    );
    assert.deepEqual(sheets[1], { name: "B", data: [[{ v: "x,y,z" }, { v: 1 }]] });
    assert.equal(JSON.stringify(sheets[0]).includes('"007"'), true);
  });
  it("still loads one valid file or text when the other is left out or undefined", async () => {
    const files = memoryFiles({ "d/x.csv": "a,b\n" });
    const fromText = await sheetsFromCsv([{ name: "T", csv: { text: "a,b\n", file: undefined } }], files);
    const fromFile = await sheetsFromCsv([{ name: "F", csv: { file: "artifacts/d/x.csv", text: undefined } }], files);
    assert.deepEqual(fromText.sheets, [{ name: "T", data: [[{ v: "a" }, { v: "b" }]] }]);
    assert.deepEqual(fromFile.sheets, [{ name: "F", data: [[{ v: "a" }, { v: "b" }]] }]);
  });
  it("uses the delimiter given over the one detected", async () => {
    const { sheets, note } = await sheetsFromCsv([{ name: "S", csv: { text: "a;b;c,d\n", delimiter: "," } }], null);
    assert.deepEqual(sheets, [{ name: "S", data: [[{ v: "a;b;c" }, { v: "d" }]] }]);
    assert.match(note, /comma-separated/);
  });
  it("passes on sheets without csv as they are, for the sheet checks to judge", async () => {
    const plain = { name: "P", data: [[1]] };
    const { sheets, note } = await sheetsFromCsv([plain, "junk", null], null);
    assert.deepEqual(sheets, [plain, "junk", null]);
    assert.equal(note, "");
  });
  it("loads a column taller than a spread of its rows into one call could take, and names its one column", async () => {
    const rows = Array.from({ length: TALL_ROWS }, (_, index) => String(index)).join("\n");
    const { sheets, note } = await sheetsFromCsv([{ name: "T", csv: { text: rows } }], null);
    const [sheet] = sheets;
    assert.equal(isRecord(sheet) && Array.isArray(sheet["data"]) ? sheet["data"].length : 0, TALL_ROWS);
    assert.match(note, new RegExp(`${TALL_ROWS} rows, 1 columns`));
    assert.doesNotMatch(note, /Only the first/);
  });
  it("loads no more rows than the row limit, and says so", async () => {
    const rows = Array.from({ length: MAX_IMPORTED_ROWS + 1 }, (_, index) => String(index)).join("\n");
    const { note } = await sheetsFromCsv([{ name: "R", csv: { text: rows } }], null);
    assert.match(
      note,
      new RegExp(
        `Only the first ${MAX_IMPORTED_ROWS} of its ${MAX_IMPORTED_ROWS + 1} rows were loaded: a sheet takes at most 1,000,000 cells and 250,000 rows from a CSV`,
      ),
    );
  });
  it("says when the CSV was empty, cut short, or held an unclosed quote", async () => {
    const empty = await sheetsFromCsv([{ name: "E", csv: { text: "" } }], null);
    assert.deepEqual(empty.sheets, [{ name: "E", data: [[]] }]);
    assert.match(empty.note, /The CSV was empty/);
    const keptRows = MAX_IMPORTED_CELLS / WIDE_COLUMNS;
    const rows = Array.from({ length: keptRows + 1 }, (_, index) => Array.from({ length: WIDE_COLUMNS }, () => String(index)).join(",")).join("\n");
    const cut = await sheetsFromCsv([{ name: "C", csv: { text: rows } }], null);
    assert.match(cut.note, new RegExp(`Only the first ${keptRows} of its ${keptRows + 1} rows were loaded`));
    const unclosed = await sheetsFromCsv([{ name: "Q", csv: { text: 'a\nb,"c\nd' } }], null);
    assert.match(unclosed.note, /A quote opened on line 2 is never closed/);
  });
});

const refused = async (sheet: unknown, pattern: RegExp, files = memoryFiles({ "d/x.csv": "a" })) => assert.rejects(sheetsFromCsv([sheet], files), pattern);

describe("sheetsFromCsv refuses", () => {
  it("data and csv together, or a csv that is not one source", async () => {
    await refused({ name: "S", data: [[1]], csv: { text: "a" } }, /Sheet "S": give data or csv, not both/);
    await refused({ name: "S", csv: "a,b" }, /csv must be \{ file \} or \{ text \}/);
    await refused({ name: "S", csv: {} }, /exactly one of file and text/);
    await refused({ name: "S", csv: { file: "artifacts/d/x.csv", text: "a" } }, /exactly one of file and text/);
    await refused({ name: "S", csv: { text: 5 } }, /exactly one of file and text/);
  });
  it("a file or text of the wrong type, even beside a valid other one", async () => {
    const wrongs: unknown[] = [5, null, false, {}, ["a"]];
    const sentence = /Sheet "S": csv takes exactly one of file and text, as a string/;
    await Promise.all(
      wrongs.flatMap((wrong) => [
        refused({ name: "S", csv: { file: wrong, text: "a,b" } }, sentence),
        refused({ name: "S", csv: { file: "artifacts/d/x.csv", text: wrong } }, sentence),
      ]),
    );
  });
  it("a delimiter outside the four", async () => {
    await refused({ name: "S", csv: { text: "a", delimiter: ":" } }, /csv\.delimiter must be one of/);
  });
  it("a file outside artifacts/, of another kind, missing, or too large", async () => {
    await refused({ name: "S", csv: { file: "d/x.csv" } }, /under artifacts\//);
    await refused({ name: "S", csv: { file: "artifacts/d/x.json" } }, /\.csv, \.tsv or \.txt/);
    await refused({ name: "S", csv: { file: "artifacts/d/y.csv" } }, /does not exist/);
    const huge = { ...memoryFiles({ "d/x.csv": "a" }), stat: async () => ({ mtimeMs: 0, size: MAX_CSV_MB * 1024 * 1024 + 1 }) };
    await refused({ name: "S", csv: { file: "artifacts/d/x.csv" } }, /: artifacts\/d\/x\.csv is \d+ bytes; a CSV import reads at most/, huge);
  });
  it("a file when the host has no files.artifacts", async () => {
    await assert.rejects(sheetsFromCsv([{ name: "S", csv: { file: "artifacts/d/x.csv" } }], null), /give csv\.text instead/);
  });
});

describe("isArtifactsCsvPath", () => {
  it("takes .csv, .tsv and .txt files under artifacts/", () => {
    ["artifacts/a.csv", "artifacts/data/2026/b.TSV", "artifacts/x/y.txt"].forEach((path) => assert.equal(isArtifactsCsvPath(path), true, path));
  });
  it("refuses traversal, empty segments, backslashes, other roots and kinds", () => {
    [
      "artifacts/../a.csv",
      "artifacts//a.csv",
      "artifacts/./a.csv",
      "artifacts\\a.csv",
      "data/a.csv",
      "artifacts/a.xlsx",
      "artifacts/a.csv.json",
      "/artifacts/a.csv",
    ].forEach((path) => assert.equal(isArtifactsCsvPath(path), false, path));
  });
});

describe("executeSpreadsheet with a csv sheet", () => {
  it("saves the loaded cells, formulas on another sheet read them, and the reply says what was loaded", async () => {
    const files = memoryFiles({ "data/sales.csv": SALES });
    const result = await executeSpreadsheet(hostContext(files), {
      title: "Sales",
      sheets: [
        { name: "Data", csv: { file: "artifacts/data/sales.csv" } },
        { name: "Summary", data: [[{ v: "=SUM(Data!B2:B3)" }]] },
      ],
      explain: ["Summary!A1"],
    });
    const savedPath = String(result.data?.sheets);
    const saved: unknown = JSON.parse(files.store.get(savedPath.slice("artifacts/".length)) ?? "null");
    assert.ok(Array.isArray(saved) && !JSON.stringify(saved).includes('"csv"'));
    assert.match(result.message ?? "", /Sheet "Data" was loaded from CSV \(comma-separated\): 3 rows, 3 columns/);
    assert.match(result.message ?? "", /Summary!A1[^.]*215/);
  });
  it("answers without files.artifacts with the loaded workbook itself", async () => {
    const result = await executeSpreadsheet({}, { title: "T", sheets: [{ name: "S", csv: { text: "a\tb\n1\t2\n" } }] });
    assert.deepEqual(result.data?.sheets, [
      {
        name: "S",
        data: [
          [{ v: "a" }, { v: "b" }],
          [{ v: 1 }, { v: 2 }],
        ],
      },
    ]);
    assert.match(result.message ?? "", /tab-separated/);
  });
});
