// A call's `export` read and matched to the workbook (exportRequest.ts, exportTargets.ts), the reply's sentence
// about it (exportNote.ts), and the paths it may write (paths.ts). Rerun the generated paths with EXPORT_PATH_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { exportRequests, MAX_EXPORTS } from "../../src/core/exportRequest.js";
import { exportTargets } from "../../src/core/exportTargets.js";
import { exportNote } from "../../src/core/exportNote.js";
import { isArtifactsExportPath } from "../../src/core/paths.js";
import { forTrials, type Random } from "../engine/seededRandom.js";

const refusal = (raw: unknown): string => {
  try {
    exportRequests(raw);
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  return "";
};

describe("exportRequests", () => {
  it("reads an .xlsx of the workbook and a .csv of a named sheet", () => {
    assert.deepEqual(exportRequests([{ file: "artifacts/out/clean.csv", sheet: "Clean" }, { file: "artifacts/out/report.XLSX" }]), [
      { file: "artifacts/out/clean.csv", format: "csv", sheet: "Clean" },
      { file: "artifacts/out/report.XLSX", format: "xlsx", sheet: null },
    ]);
  });
  it("reads an .ods of the whole workbook, which takes no sheet", () => {
    assert.deepEqual(exportRequests([{ file: "artifacts/out/model.ods" }, { file: "artifacts/out/b.ODS" }]), [
      { file: "artifacts/out/model.ods", format: "ods", sheet: null },
      { file: "artifacts/out/b.ODS", format: "ods", sheet: null },
    ]);
    assert.match(refusal([{ file: "artifacts/a.ods", sheet: "Data" }]), /an \.ods file holds the whole workbook, so it takes no sheet/);
  });
  it("asks for nothing when export is left out", () => {
    assert.deepEqual(exportRequests(undefined), []);
  });
  it("reads a .csv without a sheet, for the workbook's only sheet", () => {
    assert.deepEqual(exportRequests([{ file: "artifacts/a.csv" }]), [{ file: "artifacts/a.csv", format: "csv", sheet: null }]);
  });
  it("refuses an export that is not a list, or an empty one", () => {
    [null, "artifacts/a.csv", { file: "artifacts/a.csv" }, [], 3].forEach((raw) => assert.match(refusal(raw), /^export must be a list of files/));
  });
  it("refuses more files than a call writes", () => {
    const many = Array.from({ length: MAX_EXPORTS + 1 }, (_, index) => ({ file: `artifacts/out/f${index}.csv` }));
    assert.match(refusal(many), new RegExp(`lists ${MAX_EXPORTS + 1} files; a call writes at most ${MAX_EXPORTS}`));
    assert.equal(exportRequests(many.slice(0, MAX_EXPORTS)).length, MAX_EXPORTS);
  });
  it("refuses an entry that is not an object, or a hole", () => {
    assert.match(refusal(["artifacts/a.csv"]), /^export entry 1 is the text "artifacts\/a.csv"; each entry is/);
    const holed: unknown[] = [{ file: "artifacts/a.csv" }, { file: "artifacts/b.csv" }];
    delete holed[1];
    assert.match(refusal(holed), /^export entry 2 is missing/);
  });
  it("refuses a file that is not a path, not .xlsx, .csv or JSON, outside artifacts/, or JSON in artifacts/spreadsheets/", () => {
    assert.match(refusal([{ file: 3 }]), /entry 1: file is the number 3, not a path/);
    assert.match(refusal([{}]), /entry 1: file is missing, not a path/);
    [
      "artifacts/spreadsheets/2026/12/abc.json",
      "artifacts/Spreadsheets/rows.jsonl",
      "artifacts/\u017Fpreadsheets/2026/12/abc.json",
      "artifacts/out/data.json5",
      "artifacts/out/report.xls",
      "artifacts/out/data.tsv",
      "out/report.xlsx",
      "/etc/report.csv",
      "artifacts/../report.csv",
      "artifacts/out/./report.csv",
      "artifacts//report.csv",
      "artifacts\\out\\report.csv",
      "artifacts/report.csv/",
      "artifacts/",
      "",
    ].forEach((file) => assert.match(refusal([{ file }]), /must be an \.xlsx, \.ods, \.csv, \.json, \.jsonl or \.ndjson file under artifacts\//, file));
  });
  it("refuses a sheet that is not text, a sheet on an .xlsx, and keys it does not take", () => {
    assert.match(refusal([{ file: "artifacts/a.csv", sheet: 1 }]), /sheet is the number 1, not a sheet name/);
    assert.match(refusal([{ file: "artifacts/a.xlsx", sheet: "Data" }]), /an \.xlsx file holds the whole workbook, so it takes no sheet/);
    assert.match(refusal([{ file: "artifacts/a.csv", delimiter: ";" }]), /takes only file and sheet, not delimiter/);
  });
  it("refuses a file named twice in two Unicode forms", () => {
    assert.match(refusal([{ file: "artifacts/e\u0301.csv" }, { file: "artifacts/\u00e9.csv" }]), /more than once/);
  });
  it("refuses a file named twice, also when only its case differs", () => {
    assert.match(
      refusal([
        { file: "artifacts/a.csv", sheet: "X" },
        { file: "artifacts/A.CSV", sheet: "Y" },
      ]),
      /names "artifacts\/A.CSV" more than once/,
    );
  });
});

describe("exportTargets", () => {
  const requests = exportRequests([{ file: "artifacts/w.xlsx" }, { file: "artifacts/b.csv", sheet: "budget" }]);
  it("matches a .csv to its sheet without case, an .xlsx to the whole workbook", () => {
    assert.deepEqual(exportTargets(requests, ["Data", "Budget"]), [
      { file: "artifacts/w.xlsx", format: "xlsx", sheetIndex: null },
      { file: "artifacts/b.csv", format: "csv", sheetIndex: 1 },
    ]);
  });
  it("matches an .ods to the whole workbook, however many sheets it has", () => {
    assert.deepEqual(exportTargets(exportRequests([{ file: "artifacts/m.ods" }]), ["A", "B"]), [{ file: "artifacts/m.ods", format: "ods", sheetIndex: null }]);
  });
  it("prefers the sheet spelled exactly so", () => {
    assert.equal(exportTargets(requests, ["BUDGET", "budget"])[1]?.sheetIndex, 1);
  });
  it("writes the only sheet for a .csv without a sheet, and refuses one when there are more", () => {
    const bare = exportRequests([{ file: "artifacts/a.csv" }]);
    assert.equal(exportTargets(bare, ["Only"])[0]?.sheetIndex, 0);
    assert.throws(() => exportTargets(bare, ["A", "B"]), /the workbook has 2 sheets, so a \.csv file needs sheet, one of "A", "B"/);
  });
  it("refuses a sheet the workbook does not have", () => {
    assert.throws(() => exportTargets(requests, ["Data"]), /export "artifacts\/b.csv": there is no sheet "budget"; the sheets are "Data"/);
  });
  it("matches nothing for no requests", () => {
    assert.deepEqual(exportTargets([], []), []);
  });
});

describe("exportNote", () => {
  it("names each file and what it holds, and a file written over", () => {
    assert.equal(
      exportNote([
        { file: "artifacts/r.xlsx", sheetName: null, replaced: false },
        { file: "artifacts/c.csv", sheetName: "Clean", replaced: true },
      ]),
      ' Wrote artifacts/r.xlsx (the whole workbook); artifacts/c.csv (sheet "Clean", replacing the file that was there).',
    );
  });
  it("says after a file what it could not keep", () => {
    assert.equal(
      exportNote([{ file: "artifacts/m.ods", sheetName: null, replaced: false, shortfall: "LibreOffice has no LAMBDA" }]),
      " Wrote artifacts/m.ods (the whole workbook): LibreOffice has no LAMBDA.",
    );
    assert.equal(exportNote([{ file: "artifacts/m.ods", sheetName: null, replaced: false, shortfall: "" }]), " Wrote artifacts/m.ods (the whole workbook).");
  });
  it("says nothing for no files", () => {
    assert.equal(exportNote([]), "");
  });
});

const SEGMENTS = ["out", "a b", "レポート", "", ".", "..", "x.json", "spreadsheets", "Spreadsheets", "report.csv"];
const NAMES = [
  "r.xlsx",
  "r.XLSX",
  "r.ods",
  "r.Ods",
  "r.odt",
  "r.fods",
  "c.csv",
  "c.Csv",
  "r.xls",
  "r.xlsm",
  "r.json",
  "r.JSONL",
  "r.ndjson",
  "r.json5",
  "r.tsv",
  "r.csv.json",
  "r.json.csv",
  "..",
  "",
];
const pick = (random: Random, items: readonly string[]): string => items[Math.floor(random() * items.length)] ?? "";
const PATH_TRIALS = 2000;

/** A path built from awkward segments, under `artifacts/` or another root. */
function generatedPath(random: Random): string {
  const root = pick(random, ["artifacts", "artifacts", "Artifacts", "data", ""]);
  const folders = Array.from({ length: Math.floor(random() * 3) }, () => pick(random, SEGMENTS));
  return [root, ...folders, pick(random, NAMES)].join(pick(random, ["/", "/", "/", "\\"]));
}

const exportSeed = Number(process.env["EXPORT_PATH_SEED"] ?? Date.now() % 1_000_000);

describe(`isArtifactsExportPath on generated paths (seed ${exportSeed})`, () => {
  it("accepts exactly an .xlsx, .ods, .csv or JSON file under artifacts/ with no traversal, empty or backslash segment, no JSON in spreadsheets/", () => {
    forTrials(exportSeed, PATH_TRIALS, (random) => {
      const path = generatedPath(random);
      const segments = path.split("/");
      const expected =
        segments[0] === "artifacts" &&
        segments.length > 1 &&
        !path.includes("\\") &&
        segments.every((segment) => segment !== "" && segment !== "." && segment !== "..") &&
        /\.(xlsx|ods|csv|json|jsonl|ndjson)$/i.test(path) &&
        !(/\.(json|jsonl|ndjson)$/i.test(path) && segments[1]?.toLowerCase() === "spreadsheets");
      assert.equal(isArtifactsExportPath(path), expected, `seed ${exportSeed}: ${JSON.stringify(path)}`);
      if (expected && /\.json$/i.test(path)) assert.notEqual(segments[1]?.toLowerCase(), "spreadsheets");
    });
  });
});
