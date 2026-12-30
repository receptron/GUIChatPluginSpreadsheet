import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import type { ToolContext } from "gui-chat-protocol";
import { executeSpreadsheet } from "../../src/core/plugin.js";
import { MAX_XLSX_MB, MAX_XLSX_UNPACKED_MB, withOpenedSheets } from "../../src/core/xlsxImport.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";
import { bytesFiles, filesContext, withDeclaredSize, xlsxBytes } from "./xlsxBooks.js";
import { withZerosPart } from "./zipPackages.js";

const FILE = "artifacts/uploads/budget.xlsx";
const REL = "uploads/budget.xlsx";
const BYTES_PER_MB = 1024 * 1024;

const budget = xlsxBytes([
  [
    "Budget",
    {
      "!ref": "A1:B3",
      "!merges": [{ s: { r: 0, c: 0 }, e: { r: 0, c: 1 } }],
      A1: { t: "s", v: "Monthly budget", c: [{ a: "me", t: "A note" }] },
      A2: { t: "s", v: "Rent" },
      B2: { t: "n", v: 1500, z: "$#,##0" },
      A3: { t: "s", v: "Total" },
      B3: { t: "n", v: 1500, f: "SUM(B2:B2)", z: "$#,##0" },
    },
  ],
]);

/** Calls the tool with `args` as a model could send them, shapes the schema refuses included. */
const open = async (args: Record<string, unknown>, context: ToolContext = filesContext(bytesFiles({ [REL]: budget }))) =>
  executeSpreadsheet(context, JSON.parse(JSON.stringify({ title: "Budget", ...args })));

const savedSheets = async (args: Record<string, unknown>): Promise<SpreadsheetSheet[]> => {
  const files = bytesFiles({ [REL]: budget });
  const result = await open(args, filesContext(files));
  const saved = [...files.store.entries()].find(([path]) => path.startsWith("spreadsheets/"));
  assert.ok(saved, result.message);
  return JSON.parse(new TextDecoder().decode(saved[1]));
};

describe("executeSpreadsheet with xlsx: opening an Excel file", () => {
  it("opens every sheet of the file, its notes included, and says what was loaded", async () => {
    const result = await open({ xlsx: { file: FILE } });
    assert.match(result.message, /Opened artifacts\/uploads\/budget\.xlsx: 1 sheet, "Budget" \(3 rows, 2 columns, 1 formula\)\./);
    assert.doesNotMatch(result.message, /Not kept from the file/);
    const [sheet] = await savedSheets({ xlsx: { file: FILE } });
    assert.deepEqual(sheet?.notes, [{ cell: "A1", text: "A note", author: "me" }]);
    assert.deepEqual(sheet?.data[2], [{ v: "Total" }, { v: "=SUM(B2:B2)", f: "$#,##0" }]);
    assert.deepEqual(sheet?.merges, ["A1:B1"]);
  });

  it("keeps a file's merged cells, dropping a covered cell's value with a note as merges given in a call do", async () => {
    const merged = xlsxBytes([
      [
        "Report",
        {
          "!ref": "A1:C3",
          "!merges": [
            { s: { r: 0, c: 0 }, e: { r: 0, c: 2 } },
            { s: { r: 2, c: 1 }, e: { r: 1, c: 0 } },
            { s: { r: 1, c: 1 }, e: { r: 1, c: 2 } },
          ],
          A1: { t: "s", v: "Title" },
          C1: { t: "n", v: 7 },
          A2: { t: "n", v: 1 },
        },
      ],
    ]);
    const files = bytesFiles({ [REL]: merged });
    const result = await open({ xlsx: { file: FILE } }, filesContext(files));
    assert.doesNotMatch(result.message, /merged cells/);
    assert.match(result.message, /Sheet "Report": these covered cells' values were dropped, as a merged block keeps only its top-left cell's value: C1\./);
    assert.match(result.message, /Sheet "Report": these merges were not made: "B2:C2" overlaps A2:B3\./);
    const saved = [...files.store.entries()].find(([path]) => path.startsWith("spreadsheets/"));
    assert.ok(saved);
    const [sheet]: SpreadsheetSheet[] = JSON.parse(new TextDecoder().decode(saved[1]));
    assert.deepEqual(sheet?.merges, ["A1:C1", "A2:B3"]);
    assert.deepEqual(sheet?.data[0], [{ v: "Title" }, null, {}]);
  });

  it("adds the sheets given after the opened ones, and refuses one taking an opened sheet's name", async () => {
    const extra = { name: "Analysis", data: [[{ v: "=Budget!B3*12" }]] };
    const sheets = await savedSheets({ xlsx: { file: FILE }, sheets: [extra] });
    assert.deepEqual(
      sheets.map((sheet) => sheet.name),
      ["Budget", "Analysis"],
    );
    await assert.rejects(open({ xlsx: { file: FILE }, sheets: [{ name: "budget", data: [[]] }] }), /Sheet "budget" is also a sheet of the opened workbook/);
  });

  it("loads a sheet given as CSV after the opened ones, with both notes in the reply", async () => {
    const result = await open({ xlsx: { file: FILE }, sheets: [{ name: "Rates", csv: { text: "Month,Rate\nJan,0.05" } }] });
    assert.match(result.message, /Opened artifacts\/uploads\/budget\.xlsx: 1 sheet/);
    const sheets = await savedSheets({ xlsx: { file: FILE }, sheets: [{ name: "Rates", csv: { text: "Month,Rate\nJan,0.05" } }] });
    assert.deepEqual(
      sheets.map((sheet) => sheet.name),
      ["Budget", "Rates"],
    );
    assert.deepEqual(sheets[1]?.data[1], [{ v: "Jan" }, { v: 0.05 }]);
  });

  it("refuses to open a file without files.artifacts, and a call with neither sheets nor xlsx", async () => {
    await assert.rejects(open({ xlsx: { file: FILE } }, {}), /does not provide files\.artifacts/);
    await assert.rejects(open({}), /At least one sheet is required.*xlsx must name an Excel file/);
  });

  it("refuses a request that is not { file } naming a .xlsx, .xlsm, .xls or .ods under artifacts/", async () => {
    await assert.rejects(open({ xlsx: "budget.xlsx" }), /xlsx must be \{ "file"/);
    await assert.rejects(open({ xlsx: { path: FILE } }), /xlsx must be \{ "file"/);
    const refused = [
      "uploads/budget.xlsx",
      "artifacts/budget.xlsb",
      "artifacts/budget.csv",
      "artifacts/budget.odt",
      "artifacts/budget.fods",
      "artifacts/../budget.xlsx",
      "artifacts//budget.xlsx",
      "artifacts\\budget.xlsx",
      "artifacts/a\\b.xlsx",
    ];
    await Promise.all(refused.map((file) => assert.rejects(open({ xlsx: { file } }), /must be a \.xlsx, \.xlsm, \.xls or \.ods file under artifacts\//, file)));
    await assert.rejects(open({ xlsx: { file: "artifacts/uploads/missing.xlsx" } }), /does not exist/);
  });

  it("refuses a corrupt file, a file that is not a zip package, and a file past the size limit", async () => {
    const garbage = Uint8Array.from({ length: 64 }, (_, index) => (index * 37) % 256);
    const zipHeaderOnly = Uint8Array.from([0x50, 0x4b, 0x03, 0x04, ...garbage]);
    const tooLarge = new Uint8Array(MAX_XLSX_MB * BYTES_PER_MB + 1);
    tooLarge.set([0x50, 0x4b, 0x03, 0x04]);
    const files = bytesFiles({ "a.xlsx": garbage, "b.xlsx": zipHeaderOnly, "c.xlsx": tooLarge, "d.xlsx": new Uint8Array() });
    const context = filesContext(files);
    await assert.rejects(open({ xlsx: { file: "artifacts/a.xlsx" } }, context), /artifacts\/a\.xlsx is not an \.xlsx workbook: it is not a zip package/);
    await assert.rejects(open({ xlsx: { file: "artifacts/b.xlsx" } }, context), /artifacts\/b\.xlsx could not be read as an \.xlsx workbook/);
    await assert.rejects(open({ xlsx: { file: "artifacts/c.xlsx" } }, context), /artifacts\/c\.xlsx is \d+ bytes; opening a workbook reads at most \d+/);
    await assert.rejects(open({ xlsx: { file: "artifacts/d.xlsx" } }, context), /not a zip package/);
  });

  it("refuses a small file whose package declares it unpacks past the limit, before unpacking it", async () => {
    const bomb = withDeclaredSize(budget, MAX_XLSX_UNPACKED_MB * BYTES_PER_MB + 1);
    const context = filesContext(bytesFiles({ "bomb.xlsx": bomb }));
    await assert.rejects(
      open({ xlsx: { file: "artifacts/bomb.xlsx" } }, context),
      /artifacts\/bomb\.xlsx unpacks to \d+ bytes; opening a workbook unpacks at most \d+/,
    );
  });

  it("refuses a workbook with a part that unpacks past what its directory declares, before SheetJS unpacks it", async () => {
    const context = filesContext(bytesFiles({ "bomb.xlsx": withZerosPart(budget) }));
    await assert.rejects(
      open({ xlsx: { file: "artifacts/bomb.xlsx" } }, context),
      /artifacts\/bomb\.xlsx could not be read as an \.xlsx workbook: part xl\/media\/zeros\.bin unpacks past the \d+ bytes its directory declares/,
    );
  });

  it("refuses bytes past the size limit even when the host's stat reports fewer", async () => {
    const tooLarge = new Uint8Array(MAX_XLSX_MB * BYTES_PER_MB + 1);
    tooLarge.set([0x50, 0x4b, 0x03, 0x04]);
    const files = bytesFiles({ "c.xlsx": tooLarge });
    const context = filesContext({ ...files, stat: async () => ({ mtimeMs: 0, size: 1 }) });
    await assert.rejects(open({ xlsx: { file: "artifacts/c.xlsx" } }, context), /artifacts\/c\.xlsx is \d+ bytes; opening a workbook reads at most \d+/);
  });
});

describe("executeSpreadsheet with xlsx: opening an OpenDocument (.ods) file", () => {
  const ods = new Uint8Array(readFileSync(new URL("./fixtures/ods/budget.ods", import.meta.url)));
  const odsFiles = () => bytesFiles({ "uploads/budget.ods": ods });

  it("opens every sheet, with formulas reading other sheets, and says what ODS loses", async () => {
    const files = odsFiles();
    const result = await open({ xlsx: { file: "artifacts/uploads/budget.ods" } }, filesContext(files));
    assert.match(
      result.message,
      /Opened artifacts\/uploads\/budget\.ods: 3 sheets, "Budget" \(6 rows, 4 columns, 4 formulas\), "Other" \(2 rows, 1 column, 1 formula\)/,
    );
    assert.match(result.message, /Sheets hidden in Excel stay hidden, and a download writes them hidden; the card still shows them: "Hidden"\./);
    assert.match(result.message, /Not kept from the file: comments and notes, merged cells\./);
    assert.match(result.message, /From an \.ods file, number formats are kept where ODS writes them in a form Excel has/);
    const saved = [...files.store.entries()].find(([path]) => path.startsWith("spreadsheets/"));
    assert.ok(saved, result.message);
    const sheets: SpreadsheetSheet[] = JSON.parse(new TextDecoder().decode(saved[1]));
    assert.deepEqual(sheets[1]?.data[1], [{ v: "=Budget!B4+A1" }]);
  });

  it("names the format in what it refuses", async () => {
    const garbage = Uint8Array.from({ length: 64 }, (_, index) => (index * 37) % 256);
    const context = filesContext(bytesFiles({ "a.ods": garbage, "b.ods": Uint8Array.from([0x50, 0x4b, 0x03, 0x04, ...garbage]) }));
    await assert.rejects(open({ xlsx: { file: "artifacts/a.ods" } }, context), /artifacts\/a\.ods is not an \.ods workbook: it is not a zip package/);
    await assert.rejects(open({ xlsx: { file: "artifacts/b.ods" } }, context), /artifacts\/b\.ods could not be read as an \.ods workbook/);
  });

  it("refuses a small .ods whose repeated cells would make the parser build too many, before parsing it", async () => {
    const container = XLSX.CFB.read(ods, { type: "array" });
    const content = XLSX.CFB.find(container, "content.xml");
    assert.ok(content);
    const repeated =
      '<table:table-row table:number-rows-repeated="1000000"><table:table-cell table:number-columns-repeated="16384"><text:p>1</text:p></table:table-cell></table:table-row>';
    content.content = new TextEncoder().encode(
      new TextDecoder().decode(Uint8Array.from(content.content)).replace("<table:table-row", `${repeated}<table:table-row`),
    );
    content.size = content.content.length;
    const bomb = new Uint8Array(XLSX.CFB.write(container, { fileType: "zip", type: "array" }));
    const context = filesContext(bytesFiles({ "repeats.ods": bomb }));
    await assert.rejects(
      open({ xlsx: { file: "artifacts/repeats.ods" } }, context),
      /artifacts\/repeats\.ods could not be read as an \.ods workbook: its repeated cells come to \d+ cells/,
    );
  });

  it("refuses a small .ods whose package declares it unpacks past the limit", async () => {
    const context = filesContext(bytesFiles({ "bomb.ods": withDeclaredSize(ods, MAX_XLSX_UNPACKED_MB * BYTES_PER_MB + 1) }));
    await assert.rejects(open({ xlsx: { file: "artifacts/bomb.ods" } }, context), /artifacts\/bomb\.ods unpacks to \d+ bytes/);
  });
});

describe("withOpenedSheets", () => {
  const opened: SpreadsheetSheet[] = [{ name: "Data", data: [[]] }];
  it("passes the given sheets on untouched when nothing was opened", () => {
    assert.equal(withOpenedSheets([], "not sheets"), "not sheets");
    assert.equal(withOpenedSheets([], undefined), undefined);
  });
  it("puts the opened sheets first, a lone given sheet after them", () => {
    assert.deepEqual(withOpenedSheets(opened, undefined), opened);
    assert.deepEqual(withOpenedSheets(opened, { name: "More", data: [[]] }), [...opened, { name: "More", data: [[]] }]);
    assert.deepEqual(withOpenedSheets(opened, [null]), [...opened, null]);
  });
});
