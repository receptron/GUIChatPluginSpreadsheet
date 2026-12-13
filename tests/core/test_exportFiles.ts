// A call's `export` through the tool's entry point: the files written beside the workbook on a create or an edit,
// the bytes the Download buttons write, CSV that reads back through the plugin's own loader, and every refusal
// writing nothing. Rerun the generated sheets with EXPORT_CSV_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import type { FileOps } from "gui-chat-protocol";
import { pluginCore } from "../../src/core/plugin.js";
import { workbookFileBytes, workbookForExcel, xlsxBytes } from "../../src/vue/excelDownload.js";
import { odsFile } from "../../src/vue/odsDownload.js";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.js";
import { calculatedValues } from "../../src/core/shownTexts.js";
import { openingFilters } from "../../src/core/filteredEngineSheets.js";
import type { SpreadsheetArgs, SpreadsheetEditArgs, SpreadsheetSheet } from "../../src/core/types.js";
import { bytesFiles, filesContext } from "./xlsxBooks.js";
import { forTrials, type Random } from "../engine/seededRandom.js";

const BOOK: SpreadsheetSheet[] = [
  {
    name: "Data",
    data: [
      [{ v: "Item" }, { v: "Amount" }],
      [{ v: "A, with comma" }, { v: 10, s: { bold: true } }],
      [{ v: 'Say "hi"' }, { v: 20 }],
    ],
  },
  { name: "Clean", data: [[{ v: "Total" }, { v: "=SUM(Data!B2:B3)" }, { v: true }]] },
];

type CallArgs = Omit<SpreadsheetArgs, "title"> | Omit<SpreadsheetEditArgs, "title">;

const call = async (files: FileOps | null, args: CallArgs): Promise<string> => {
  const result = await pluginCore.execute(files === null ? {} : filesContext(files), { title: "Report", ...args });
  return result.message ?? "";
};

const failure = async (run: () => Promise<unknown>): Promise<string> => {
  try {
    await run();
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  return "";
};

const DOWNLOAD = { customFunctions: NO_CUSTOM_FUNCTIONS, preferDDMMYYYY: false };
// The byte-order mark the CSV button writes is kept, to be seen.
const text = (bytes: Uint8Array | undefined): string => new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes);

const folded = (rel: string): string => rel.replaceAll("ſ", "s");

describe("export on a new workbook", () => {
  it("writes the workbook as the Excel button's bytes and a sheet as its CSV, and names them", async () => {
    const files = bytesFiles();
    const message = await call(files, { sheets: BOOK, export: [{ file: "artifacts/out/clean.csv", sheet: "clean" }, { file: "artifacts/out/report.xlsx" }] });
    assert.deepEqual(files.store.get("out/report.xlsx"), workbookFileBytes(BOOK, { ...DOWNLOAD, filters: openingFilters(BOOK) }));
    assert.equal(text(files.store.get("out/clean.csv")), "﻿Total,30,TRUE\r\n");
    assert.match(message, / Wrote artifacts\/out\/clean.csv \(sheet "Clean"\); artifacts\/out\/report.xlsx \(the whole workbook\)\.$/);
    assert.equal([...files.store.keys()].filter((key) => key.startsWith("spreadsheets/")).length, 1);
  });
  it("writes an .ods as the ODS button's bytes, and says after it what the file could not keep", async () => {
    const files = bytesFiles();
    const book: SpreadsheetSheet[] = [...BOOK, { name: "More", data: [[{ v: 1.5, f: "[h]:mm" }, { v: "=Data!B2#" }]] }];
    const message = await call(files, { sheets: book, export: [{ file: "artifacts/out/report.ods" }] });
    assert.deepEqual(files.store.get("out/report.ods"), odsFile(book, { ...DOWNLOAD, filters: openingFilters(book) }).bytes);
    assert.match(
      message,
      / Wrote artifacts\/out\/report.ods \(the whole workbook\): LibreOffice has no ANCHORARRAY, so it shows #NAME\? there when it recalculates; 1 number cell shows in General, as ODS has no style here for its format\.$/,
    );
  });

  it("writes the only sheet for a .csv without a sheet, quoting as RFC 4180 does", async () => {
    const files = bytesFiles();
    await call(files, { sheets: BOOK.slice(0, 1), export: [{ file: "artifacts/a.csv" }] });
    assert.equal(text(files.store.get("a.csv")), '﻿Item,Amount\r\n"A, with comma",10\r\n"Say ""hi""",20\r\n');
  });
  it("writes in order, so two names a disk takes for one file leave the later one and say so", async () => {
    const files = bytesFiles();
    const folding: FileOps = { ...files, exists: async (rel) => files.exists(folded(rel)), write: async (rel, content) => files.write(folded(rel), content) };
    const message = await call(folding, {
      sheets: BOOK,
      export: [
        { file: "artifacts/ſ.csv", sheet: "Data" },
        { file: "artifacts/s.csv", sheet: "Clean" },
      ],
    });
    assert.match(message, / Wrote artifacts\/ſ.csv \(sheet "Data"\); artifacts\/s.csv \(sheet "Clean", replacing the file that was there\)\.$/);
    assert.equal(text(files.store.get("s.csv")), "\uFEFFTotal,30,TRUE\r\n");
  });
  it("writes over a file already there and says so", async () => {
    const files = bytesFiles();
    await files.write("out/a.csv", "old");
    const message = await call(files, { sheets: BOOK.slice(1), export: [{ file: "artifacts/out/a.csv" }] });
    assert.match(message, /artifacts\/out\/a.csv \(sheet "Clean", replacing the file that was there\)/);
    assert.equal(text(files.store.get("out/a.csv")), "﻿Total,#REF!,TRUE\r\n");
  });
  it("writes nothing, not even the workbook, when an export names no sheet of it", async () => {
    const files = bytesFiles();
    const problem = await failure(() => call(files, { sheets: BOOK, export: [{ file: "artifacts/r.xlsx" }, { file: "artifacts/a.csv", sheet: "Nope" }] }));
    assert.match(problem, /export "artifacts\/a.csv": there is no sheet "Nope"; the sheets are "Data", "Clean"/);
    assert.equal(files.store.size, 0);
  });
  it("writes nothing on an export it cannot read", async () => {
    const files = bytesFiles();
    const problem = await failure(() => call(files, { sheets: BOOK, export: [{ file: "artifacts/spreadsheets/2026/12/0011223344556677.json" }] }));
    assert.match(problem, /must be an \.xlsx, \.ods, \.csv, \.json, \.jsonl or \.ndjson file under artifacts\//);
    assert.equal(files.store.size, 0);
  });
  it("refuses an export on a host without files.artifacts", async () => {
    assert.match(
      await failure(() => call(null, { sheets: BOOK, export: [{ file: "artifacts/r.xlsx" }] })),
      /does not provide files.artifacts, so export cannot write files/,
    );
    assert.match(await call(null, { sheets: BOOK }), /^Created spreadsheet: Report/);
  });
});

const PATH = "artifacts/spreadsheets/2026/12/00112233445566aa.json";
const REL_PATH = PATH.slice("artifacts/".length);

const savedBook = async (): Promise<ReturnType<typeof bytesFiles>> => {
  const files = bytesFiles();
  await files.write(REL_PATH, JSON.stringify(BOOK));
  return files;
};

describe("export on an edit", () => {
  it("writes the edited workbook", async () => {
    const files = await savedBook();
    const message = await call(files, { path: PATH, edits: [{ op: "set", cell: "Data!B2", v: 100 }], export: [{ file: "artifacts/c.csv", sheet: "Clean" }] });
    assert.equal(text(files.store.get("c.csv")), "﻿Total,120,TRUE\r\n");
    assert.match(message, / Wrote artifacts\/c.csv \(sheet "Clean"\)\.$/);
  });
  it("leaves the saved workbook as it was when an export names no sheet of the edited one", async () => {
    const files = await savedBook();
    const before = text(files.store.get(REL_PATH));
    const problem = await failure(() => call(files, { path: PATH, edits: [{ op: "set", cell: "Data!B2", v: 100 }], export: [{ file: "artifacts/c.csv" }] }));
    assert.match(problem, /the workbook has 2 sheets, so a \.csv file needs sheet/);
    assert.equal(text(files.store.get(REL_PATH)), before);
    assert.deepEqual([...files.store.keys()], [REL_PATH]);
  });
});

describe("workbookFileBytes", () => {
  const options = { ...DOWNLOAD, filters: [] };
  it("gives a workbook SheetJS writes alone the bytes XLSX.writeFile saved for the Excel button before", () => {
    const plain: SpreadsheetSheet[] = [{ name: "S", data: [[{ v: "a" }, { v: 1 }], [{ v: "=B1*2" }]] }];
    const saved: unknown[] = [];
    XLSX.set_fs({ writeFileSync: (_name: string, payload: unknown) => saved.push(payload) });
    XLSX.writeFile(workbookForExcel(plain, options), "spreadsheet.xlsx");
    const [payload] = saved;
    assert.ok(payload instanceof Uint8Array);
    assert.equal(Buffer.compare(Buffer.from(payload), Buffer.from(workbookFileBytes(plain, options))), 0);
  });
  it("gives a workbook with styles the patched package", () => {
    assert.deepEqual(workbookFileBytes(BOOK, options), xlsxBytes(BOOK, options));
  });
});

const WORDS = ["East", "a, b", 'q"uote', "line\nbreak", "  padded ", "ünï", "007", "TRUE text"];
const pickWord = (random: Random): string => WORDS[Math.floor(random() * WORDS.length)] ?? "";
const SMALL = 1000;
const SIZE = 5;
const CSV_TRIALS = 40;

/** A cell CSV writes and reads back as itself: a number, a boolean, a text that reads as no number, or a formula over the first column. */
function generatedCell(random: Random, row: number): SpreadsheetSheet["data"][number][number] {
  const kind = Math.floor(random() * 4);
  if (kind === 0) return { v: Math.round((random() - 0.5) * SMALL * SMALL) / SMALL };
  if (kind === 1) return { v: random() < 0.5 };
  if (kind === 2) return { v: pickWord(random) };
  return { v: `=A${row + 1}*2` };
}

/** A rectangular sheet, as a CSV file is: column A a number each formula reads. */
function generatedSheet(random: Random): SpreadsheetSheet {
  const width = Math.floor(random() * SIZE);
  return {
    name: "Gen",
    data: Array.from({ length: 1 + Math.floor(random() * SIZE) }, (_, row) => [
      { v: Math.round(random() * SMALL) },
      ...Array.from({ length: width }, () => generatedCell(random, row)),
    ]),
  };
}

const csvSeed = Number(process.env["EXPORT_CSV_SEED"] ?? Date.now() % 1_000_000);

describe(`a .csv export read back through the csv loader (seed ${csvSeed})`, () => {
  it("gives the sheet's calculated values", async () => {
    const sheets: SpreadsheetSheet[] = [];
    forTrials(csvSeed, CSV_TRIALS, (random) => {
      sheets.push(generatedSheet(random));
    });
    await sheets.reduce(async (previous, sheet, trial) => {
      await previous;
      const files = bytesFiles();
      await call(files, { sheets: [sheet], export: [{ file: "artifacts/g.csv" }] });
      await call(files, { sheets: [{ name: "Back", csv: { file: "artifacts/g.csv" } }], export: [{ file: "artifacts/h.csv" }] });
      const back = JSON.parse(text([...files.store.entries()].filter(([key]) => key.startsWith("spreadsheets/"))[1]?.[1]));
      assert.deepEqual(calculatedValues(back, 0, NO_CUSTOM_FUNCTIONS), calculatedValues([sheet], 0, NO_CUSTOM_FUNCTIONS), `seed ${csvSeed} trial ${trial}`);
      assert.deepEqual(files.store.get("h.csv"), files.store.get("g.csv"), `seed ${csvSeed} trial ${trial}`);
    }, Promise.resolve());
  });
});
