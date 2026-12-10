import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import "../../src/engine/functions/index.js";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.js";
import { workbookForExcel, xlsxBytes } from "../../src/vue/excelDownload.js";
import { withNotes } from "../../src/vue/xlsxNotes.js";
import { rewrittenPackage } from "../../src/vue/xlsxPackage.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";
import { seededRandom } from "../engine/seededRandom.js";

const OPTIONS = { customFunctions: NO_CUSTOM_FUNCTIONS, preferDDMMYYYY: false };
const SEED = Number(process.env["XLSX_NOTES_SEED"] ?? Date.now() % 1_000_000);

/** Each comment of the first sheet read back from `bytes`: text and author by cell, with the cell's value. */
function commentsOf(bytes: Uint8Array | Buffer, sheet = 0): Map<string, { text: string; author: string; value: unknown }> {
  const workbook = XLSX.read(bytes, { type: "buffer" });
  const worksheet = workbook.Sheets[workbook.SheetNames[sheet] ?? ""] ?? {};
  const found = new Map<string, { text: string; author: string; value: unknown }>();
  Object.keys(worksheet)
    .filter((key) => !key.startsWith("!"))
    .forEach((ref) => {
      const cell: XLSX.CellObject = worksheet[ref];
      const comment = cell.c?.[0];
      if (comment) found.set(ref, { text: comment.t, author: comment.a ?? "", value: cell.v });
    });
  return found;
}

const written = (sheets: SpreadsheetSheet[]): Buffer => {
  const bytes: unknown = XLSX.write(workbookForExcel(sheets, OPTIONS), { type: "buffer", bookType: "xlsx" });
  return Buffer.isBuffer(bytes) ? bytes : Buffer.alloc(0);
};

const SHEET: SpreadsheetSheet = {
  name: "Model",
  data: [
    [{ v: "Rate" }, { v: 0.05 }],
    [{ v: "Total" }, { v: "=B1*100" }],
  ],
  notes: [
    { cell: "B1", text: "From the 2024 annual report, p. 12", author: "Analyst" },
    { cell: "B2", text: "Line one\nLine two" },
    { cell: "D5", text: "Blank, past the data" },
    { cell: "Z", text: "unreadable, left out" },
  ],
};

describe("withNotes", () => {
  it("puts a hidden comment on each noted cell and a stub on a blank, growing the range", () => {
    const sheet = withNotes({ A1: { t: "n", v: 1 }, "!ref": "A1" }, [
      { row: 0, col: 0, text: "one" },
      { row: 2, col: 3, text: "far", author: "Ana" },
    ]);
    assert.equal(sheet["!ref"], "A1:D3");
    assert.deepEqual(sheet["A1"].c, Object.assign([{ a: "", t: "one" }], { hidden: true }));
    assert.equal(sheet["A1"].v, 1);
    assert.equal(sheet["D3"].t, "z");
    assert.equal(sheet["D3"].c[0].a, "Ana");
  });

  it("returns a sheet without notes as it was", () => {
    const sheet = { A1: { t: "n", v: 1 }, "!ref": "A1" };
    assert.equal(withNotes(sheet, []), sheet);
  });
});

describe("notes in the downloaded workbook", () => {
  it("reads back the same text on the same cells, values and formulas kept", () => {
    const comments = commentsOf(written([SHEET]));
    assert.deepEqual([...comments.keys()].toSorted(), ["B1", "B2", "D5"]);
    assert.deepEqual(comments.get("B1"), { text: "From the 2024 annual report, p. 12", author: "Analyst", value: 0.05 });
    assert.equal(comments.get("B2")?.text, "Line one\nLine two");
    assert.equal(comments.get("B2")?.value, 5);
    assert.equal(comments.get("D5")?.value, undefined);
  });

  it("writes the layout of a column and a row a note past the data reaches, as for a written cell", () => {
    const sheet: SpreadsheetSheet = {
      name: "Wide",
      data: [[{ v: 1 }]],
      notes: [{ cell: "D5", text: "past the data" }],
      columns: [{ column: "D", hidden: true }],
      rows: [{ row: 5, height: 40 }],
    };
    const worksheet = workbookForExcel([sheet], OPTIONS).Sheets["Wide"];
    assert.equal(worksheet?.["!cols"]?.[3]?.hidden, true);
    assert.ok(worksheet?.["!rows"]?.[4]?.hpt !== undefined);
    assert.equal(worksheet?.["!ref"], "A1:D5");
  });

  it("keeps notes through the style patch, a styled blank's note included", () => {
    const styled: SpreadsheetSheet = {
      ...SHEET,
      data: [[{ v: "Rate", s: { bold: true } }, { v: 0.05 }], [], [null, null, null, { v: null, s: { fill: "#ffff00" } }]],
      notes: [
        { cell: "A1", text: "header" },
        { cell: "D3", text: "styled blank" },
      ],
    };
    const bytes = xlsxBytes([styled], OPTIONS);
    const comments = commentsOf(bytes);
    assert.equal(comments.get("A1")?.text, "header");
    assert.equal(comments.get("D3")?.text, "styled blank");
    assert.equal(comments.get("D3")?.value, undefined);
    const sheetXml: string[] = [];
    rewrittenPackage(bytes, (read) => {
      sheetXml.push(read("xl/worksheets/sheet1.xml") ?? "");
      return new Map();
    });
    assert.match(sheetXml[0] ?? "", /<c r="D3" s="[1-9]\d*"\/>/, "the noted blank keeps its fill");
  });

  it("keeps notes beside conditional formats, the formatting placed before the notes' drawing", () => {
    const sheet: SpreadsheetSheet = {
      name: "S",
      data: [[{ v: 1 }], [{ v: 5 }]],
      conditionalFormats: [{ range: "A1:A2", type: "cellValue", operator: ">", value: 2, style: { fill: "#FFC7CE" } }],
      notes: [{ cell: "A2", text: "big" }],
    };
    const bytes = xlsxBytes([sheet], OPTIONS);
    assert.equal(commentsOf(bytes).get("A2")?.text, "big");
    const sheetXml: string[] = [];
    rewrittenPackage(bytes, (read) => {
      sheetXml.push(read("xl/worksheets/sheet1.xml") ?? "");
      return new Map();
    });
    const xml = sheetXml[0] ?? "";
    assert.ok(xml.indexOf("<conditionalFormatting") > 0 && xml.indexOf("<conditionalFormatting") < xml.indexOf("<legacyDrawing"), xml);
  });

  it("writes each sheet's own notes", () => {
    const second: SpreadsheetSheet = { name: "Two", data: [[{ v: 1 }]], notes: [{ cell: "A1", text: "on two" }] };
    const bytes = written([{ name: "One", data: [[{ v: 1 }]] }, second]);
    assert.equal(commentsOf(bytes, 0).size, 0);
    assert.equal(commentsOf(bytes, 1).get("A1")?.text, "on two");
  });

  it("round-trips generated notes", () => {
    console.log(`XLSX_NOTES_SEED=${SEED}`);
    const random = seededRandom(SEED);
    const pool = ["plain", 'with <tags> & "quotes"', "日本語のメモ", "two\nlines", "  padded  ", "$1 $& ]]>"];
    Array.from({ length: 20 }, () => {
      const notes = Array.from({ length: 1 + Math.floor(random() * 6) }, () => ({
        cell: `${String.fromCharCode(65 + Math.floor(random() * 6))}${1 + Math.floor(random() * 8)}`,
        text: pool[Math.floor(random() * pool.length)] ?? "plain",
      }));
      const sheet: SpreadsheetSheet = { name: "S", data: [[{ v: 1 }, { v: "=A1+1" }]], notes };
      const expected = new Map<string, string>();
      notes.forEach(({ cell, text }) => {
        if (!expected.has(cell)) expected.set(cell, text);
      });
      const got = new Map([...commentsOf(written([sheet]))].map(([ref, comment]) => [ref, comment.text]));
      assert.deepEqual(got, expected, `seed ${SEED}: ${JSON.stringify(notes)}`);
    });
  });
});
