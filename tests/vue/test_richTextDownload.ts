// The Download's rich text, read back by openpyxl 3.1.5 (rich_text=True): each run's text and whole font. The file
// is the Download of SHEETS, committed with what openpyxl read of it
// (regenerate: uv run tests/tools/generate_rich_text_reference.py), and opened again here.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import * as XLSX from "xlsx";
import "agentcalc/internal/functions/index";
import { NO_CUSTOM_FUNCTIONS } from "agentcalc/internal/customFunctions";
import { isRecord } from "agentcalc/internal/guards";
import { xlsxBytes, needsPatch, workbookFileBytes } from "../../src/vue/excelDownload.js";
import { inlineStringXml, plainTextOf } from "../../src/vue/xlsxRuns.js";
import { sheetXmlOf } from "./xlsxSheetXml.js";
import { readCellRuns, runParts, type CellRun } from "../../src/core/cellRuns.js";
import { readCellStyle, type CellStyle } from "../../src/core/cellStyle.js";
import { colourHex, readColour } from "../../src/core/styleColour.js";
import { zipParts } from "../../src/core/zipParts.js";
import { openedWorkbook } from "../../src/core/xlsxImport.js";
import { bytesFiles } from "../core/xlsxBooks.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";

interface ReadFont {
  bold: boolean | null;
  italic: boolean | null;
  underline: string | null;
  strike: boolean | null;
  size: number | null;
  name: string | null;
  color: string | null;
}

interface ReadRun {
  text: string;
  font: ReadFont | null;
}

const fixture = new URL("fixtures/rich-text-download/", import.meta.url);
const BOOK = new URL("download.xlsx", fixture);
const OPTIONS = { customFunctions: NO_CUSTOM_FUNCTIONS, preferDDMMYYYY: false };
const DOWNLOAD_FACE = { name: "Calibri", size: 12 };
// The Download's default text colour, the theme's dark text.
const THEME_TEXT = "theme:1";
const MANY_RUNS = 50_000;
// Far above the linear write on a loaded machine, far below a write that copies the rest of the text for every run.
const MANY_RUNS_BUDGET_MS = 2000;

const SHEETS: SpreadsheetSheet[] = [
  {
    name: "Runs",
    data: [
      [
        {
          v: "Note: check Q3",
          runs: [
            { t: "Note: ", s: { bold: true } },
            { t: "check Q3", s: { color: "red" } },
          ],
        },
      ],
      [
        {
          v: "big & <small>",
          s: { font: "Georgia", underline: "single", bold: true },
          runs: [{ t: "big" }, { t: " & <small>", s: { size: 8, underline: "none", bold: false } }],
        },
      ],
      [
        {
          v: "line\none  two",
          runs: [
            { t: "line\n", s: { italic: true, strike: true } },
            { t: "one  two", s: { font: "Arial", underline: "double", color: "#1f4e79" } },
          ],
        },
      ],
      [{ v: '="007"', runs: [{ t: "0", s: { size: 20 } }, { t: "07" }] }],
    ],
  },
];

const isReadBook = (raw: unknown): raw is { cells: { cell: string; runs: ReadRun[] }[] } => isRecord(raw) && Array.isArray(raw["cells"]);

/** What openpyxl should read of a run written over a cell in `style`: no font for a run in the cell's own. */
function expectedRun(run: CellRun, style: CellStyle | null): ReadRun {
  if (run.s === undefined) return { text: run.t, font: null };
  const font: CellStyle = { ...runParts(style), ...run.s };
  const underline = font.underline === "none" ? undefined : font.underline;
  return {
    text: run.t,
    font: {
      bold: font.bold === true,
      italic: font.italic === true,
      underline: underline ?? null,
      strike: font.strike === true ? true : null,
      size: font.size ?? DOWNLOAD_FACE.size,
      name: font.font ?? DOWNLOAD_FACE.name,
      color: font.color === undefined ? THEME_TEXT : `FF${colourHex(font.color).slice(1).toUpperCase()}`,
    },
  };
}

/** `run` with its colour as the RGB an .xlsx holds. */
function withRgb(run: CellRun): CellRun {
  const rgb = run.s?.color === undefined ? null : readColour(colourHex(run.s.color));
  return rgb === null ? run : { ...run, s: { ...run.s, color: rgb } };
}

const download = xlsxBytes(SHEETS, OPTIONS);
if (process.env["WRITE_RICH_TEXT_DOWNLOAD"] === "1") writeFileSync(BOOK, download);

const partsOf = (bytes: Uint8Array) => zipParts(XLSX.CFB.read(bytes, { type: "array" }));
const storedCells = (SHEETS[0]?.data ?? []).map((row) => row[0]);

describe("the Download's rich text, read back by openpyxl", () => {
  it("is the file the Download writes now", () => {
    const part = "xl/worksheets/sheet1.xml";
    assert.equal(partsOf(new Uint8Array(readFileSync(BOOK))).partText(part), partsOf(download).partText(part));
  });

  it("writes each run's text, and the cell's font with the run's parts over it for a run that sets any", () => {
    const parsed: unknown = JSON.parse(readFileSync(new URL("openpyxl_download.json", fixture), "utf8"));
    const cells = isReadBook(parsed) ? parsed.cells : [];
    assert.equal(cells.length, storedCells.length);
    cells.forEach(({ cell, runs }, row) => {
      const stored = storedCells[row];
      const style = readCellStyle(isRecord(stored) ? stored["s"] : undefined).style;
      const expected = (readCellRuns(stored).runs ?? []).map((run) => expectedRun(run, style));
      assert.deepEqual(
        runs.map(({ text, font }) => ({ text, font: font === null ? null : { ...font, vertAlign: undefined } })),
        expected.map(({ text, font }) => ({ text, font: font === null ? null : { ...font, vertAlign: undefined } })),
        cell,
      );
    });
  });

  it("opens again with the same runs, a named colour as its RGB", async () => {
    const book = await openedWorkbook({ file: "artifacts/runs.xlsx" }, bytesFiles({ "runs.xlsx": download }));
    const opened = (book.sheets[0]?.data ?? []).map((row) => readCellRuns(row[0]).runs);
    assert.deepEqual(
      opened,
      storedCells.map((cell) => readCellRuns(cell).runs?.map(withRgb) ?? null),
    );
  });

  it("opens again with run texts that read as codes, control characters and tabs as written", async () => {
    const texts = ["test_x0041_", "a\u0001b", "tab\there", "_xF000\t", "Hi_X0041_", "_X0041_"];
    const cells = texts.map((text) => [{ v: text, runs: [{ t: text.slice(0, 2), s: { bold: true } }, { t: text.slice(2) }] }]);
    const coded = xlsxBytes([{ name: "Coded", data: cells }], OPTIONS);
    const book = await openedWorkbook({ file: "artifacts/coded.xlsx" }, bytesFiles({ "coded.xlsx": coded }));
    assert.deepEqual(
      (book.sheets[0]?.data ?? []).map((row) => readCellRuns(row[0]).runs?.map((run) => run.t)),
      texts.map((text) => [text.slice(0, 2), text.slice(2)]),
    );
  });

  it("keeps a table header the Download made unique, and draws the others' runs", async () => {
    const header = { v: "Foo", runs: [{ t: "F", s: { bold: true } }, { t: "oo" }] };
    const sheet = {
      name: "T",
      tables: [{ name: "Items", range: "A1:B2" }],
      data: [
        [header, header],
        [1, 2],
      ],
    };
    const book = await openedWorkbook({ file: "artifacts/headers.xlsx" }, bytesFiles({ "headers.xlsx": xlsxBytes([sheet], OPTIONS) }));
    const headers = book.sheets[0]?.data[0] ?? [];
    assert.deepEqual(
      headers.map((cell) => (isRecord(cell) ? [cell["v"], readCellRuns(cell).runs?.length ?? 0] : cell)),
      [
        ["Foo", 2],
        ["Foo2", 0],
      ],
    );
  });

  it("writes runs only over a cell SheetJS writes as plain text, keeping an array formula and a number as written", () => {
    const literal = { v: '="007"', runs: [{ t: "0", s: { bold: true } }, { t: "07" }] };
    const sheet = { name: "A", arrayFormulas: ["A1:A2"], data: [[literal], [null], [literal]] };
    const xml = sheetXmlOf(xlsxBytes([sheet], OPTIONS), 1);
    assert.match(xml, /<c r="A1"[^>]*><f t="array" ref="A1:A2">/);
    assert.match(xml, /<c r="A3" t="inlineStr"><is>/);
    assert.doesNotMatch(xml, /<c r="A3"[^>]*cm=/);
  });

  it("writes many short runs in time linear in their count", () => {
    const many = Array.from({ length: MANY_RUNS }, (_, index) => ({ t: index % 2 === 0 ? "_x" : "0041_" }));
    const started = performance.now();
    inlineStringXml(many, null);
    assert.ok(performance.now() - started < MANY_RUNS_BUDGET_MS);
  });

  it("reads a written cell's plain text: a string, or the text literal of a one-cell array formula", () => {
    assert.equal(plainTextOf({ t: "s", v: "Foo" }, "A1"), "Foo");
    assert.equal(plainTextOf({ t: "s", v: "007", f: '"007"', F: "A1", D: true }, "A1"), "007");
    assert.equal(plainTextOf({ t: "s", v: 'say "hi"', f: '"say ""hi"""', F: "B2" }, "B2"), 'say "hi"');
    assert.equal(plainTextOf({ t: "s", v: "007", f: '"007"', F: "A1:A2" }, "A1"), undefined);
    assert.equal(plainTextOf({ t: "s", v: "007", f: 'UPPER("007")', F: "A1" }, "A1"), undefined);
    assert.equal(plainTextOf({ t: "n", v: 1234.5 }, "A1"), undefined);
    assert.equal(plainTextOf({ t: "s", v: 5 }, "A1"), undefined);
    assert.equal(plainTextOf(undefined, "A1"), undefined);
    assert.equal(plainTextOf("x", "A1"), undefined);
  });

  it("patches the package only when a sheet has rich text to write", () => {
    assert.equal(needsPatch(SHEETS, OPTIONS), true);
    assert.equal(needsPatch([{ name: "S", data: [[{ v: "plain", runs: [{ t: "other" }] }]] }], OPTIONS), false);
    assert.equal(needsPatch([{ name: "S", data: [[{ v: "ab", runs: [{ t: "a", s: { bold: true } }, { t: "b" }] }]] }], OPTIONS), true);
  });

  it("writes a sheet whose only formatting is rich text with its runs, through the Download's own path", async () => {
    const runs = [{ t: "a", s: { bold: true } }, { t: "b" }];
    const sheet: SpreadsheetSheet = { name: "S", data: [[{ v: "ab", runs }]] };
    const bytes = workbookFileBytes([sheet], OPTIONS);
    const xml = sheetXmlOf(bytes, 1);
    assert.match(xml, /<c r="A1"[^>]*t="inlineStr"[^>]*><is><r><rPr>[^]*?<b\/>[^]*?<t[^>]*>a<\/t><\/r><r>[^]*?<t[^>]*>b<\/t><\/r><\/is><\/c>/);
    const book = await openedWorkbook({ file: "artifacts/only-runs.xlsx" }, bytesFiles({ "only-runs.xlsx": bytes }));
    assert.deepEqual(readCellRuns(book.sheets[0]?.data[0]?.[0]).runs, runs);
  });
});
