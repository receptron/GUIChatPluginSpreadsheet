// A plain text cell that reads as a character code (`_x0041_`), written by the Download so it opens as itself.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import "agentcalc/internal/functions/index";
import { NO_CUSTOM_FUNCTIONS } from "agentcalc/internal/customFunctions";
import { codedTextCells, codedTextOf, holdsCodedText, holdsFormula, plainInlineStringXml, readsAsCode } from "../../src/vue/xlsxCodedText.js";
import { withRunsXml } from "../../src/vue/xlsxRuns.js";
import { needsPatch, workbookFileBytes, workbookForExcel } from "../../src/vue/excelDownload.js";
import { sheetXmlOf } from "./xlsxSheetXml.js";
import { downloadedAndOpened } from "./xlsxReopened.js";
import { forTrials, pick } from "../core/seededRandom.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";

const OPTIONS = { customFunctions: NO_CUSTOM_FUNCTIONS, preferDDMMYYYY: false };

describe("readsAsCode", () => {
  it("holds for a text with a whole code, in either case of x or of hex digit", () => {
    ["test_x0041_", "_x0041_", "_X0041_", "_x005F_", "_xffff_", "a_x00aB_b", "__x0041__", "_x0041__x0042_"].forEach((text) =>
      assert.equal(readsAsCode(text), true, text),
    );
  });

  it("does not hold for a text with no whole code", () => {
    ["", "plain", "_x004_", "_x00G1_", "x0041_", "_x0041", "_x00411_", "_ x0041_", "_y0041_", "x_0041_", "_x\u00410041_"].forEach((text) =>
      assert.equal(readsAsCode(text), false, text),
    );
  });

  it("does not hold for what is not a string", () => {
    [undefined, null, 41, true, {}, ["_x0041_"], { v: "_x0041_" }].forEach((value) => assert.equal(readsAsCode(value), false, JSON.stringify(value)));
  });
});

describe("codedTextOf", () => {
  it("is the text of a plain text cell that reads as a code", () => {
    assert.equal(codedTextOf({ t: "s", v: "test_x0041_" }), "test_x0041_");
    assert.equal(codedTextOf({ t: "s", v: "_x0041_", s: 1 }), "_x0041_");
  });

  it("is undefined for a formula, an array formula's range, another type, plain text or no cell", () => {
    [
      { t: "s", v: "_x0041_", f: '"_x0041_"' },
      { t: "s", v: "_x0041_", F: "A1:A2" },
      { t: "n", v: 41 },
      { t: "e", v: "_x0041_" },
      { t: "s", v: 41 },
      { t: "s", v: "plain" },
      { t: "s" },
      "_x0041_",
      null,
      undefined,
    ].forEach((cell) => assert.equal(codedTextOf(cell), undefined, JSON.stringify(cell)));
  });
});

describe("codedTextCells", () => {
  it("keeps each plain text cell that reads as a code, by address, and nothing else", () => {
    const worksheet = { "!ref": "A1:C1", "!x": { t: "s", v: "_x0041_" }, A1: { t: "s", v: "a_x0041_" }, B1: { t: "s", v: "b" }, C1: { t: "n", v: 1 } };
    assert.deepEqual([...codedTextCells(worksheet)], [["A1", { text: "a_x0041_" }]]);
  });

  it("is empty for no worksheet", () => {
    [undefined, null, "A1", 1].forEach((worksheet) => assert.equal(codedTextCells(worksheet).size, 0));
  });
});

describe("holdsCodedText", () => {
  it("holds when any sheet has a plain text cell that reads as a code", () => {
    assert.equal(holdsCodedText({ Sheets: { A: { A1: { t: "s", v: "a" } }, B: { B2: { t: "s", v: "_x0041_" } } } }), true);
  });

  it("does not hold for other cells, no sheets or no workbook", () => {
    [{ Sheets: { A: { A1: { t: "s", v: "a" }, A2: { t: "s", v: "_x0041_", f: "x" } } } }, { Sheets: {} }, { Sheets: null }, {}, null, undefined].forEach(
      (workbook) => assert.equal(holdsCodedText(workbook), false, JSON.stringify(workbook)),
    );
  });
});

describe("holdsFormula", () => {
  it("holds for a cell whose markup carries a formula element", () => {
    ['<c r="B2"><f t="dataTable" ref="B2:B3"/><v>1</v></c>', '<c r="A1"><f>A2</f></c>', '<c r="A1"><f/></c>'].forEach((xml) =>
      assert.equal(holdsFormula(xml), true, xml),
    );
  });

  it("does not hold for a value, an inline string or an element only starting with f", () => {
    ['<c r="A1" t="str"><v>f</v></c>', '<c r="A1" t="inlineStr"><is><t>&lt;f&gt;</t></is></c>', '<c r="A1"><foo/></c>', ""].forEach((xml) =>
      assert.equal(holdsFormula(xml), false, xml),
    );
  });
});

describe("plainInlineStringXml", () => {
  it("codes the underscore of each code and escapes XML, its spaces kept", () => {
    assert.equal(plainInlineStringXml("test_x0041_"), '<is><t xml:space="preserve">test_x005F_x0041_</t></is>');
    assert.equal(plainInlineStringXml(" a & <b> _X0041_\u0001"), '<is><t xml:space="preserve"> a &amp; &lt;b&gt; _x005F_X0041__x0001_</t></is>');
    assert.equal(plainInlineStringXml(""), '<is><t xml:space="preserve"></t></is>');
  });
});

describe("withRunsXml with plain text cells", () => {
  const sheetXml = '<sheetData><row r="1"><c r="A1" s="2" t="str"><v>a_x0041_</v></c><c r="B1" t="str"><v>b</v></c></row></sheetData>';
  const cells = new Map([["A1", { text: "a_x0041_" }]]);
  const inline = '<c r="A1" s="2" t="inlineStr"><is><t xml:space="preserve">a_x005F_x0041_</t></is></c>';

  it("writes such a cell as an inline string, its style kept, and leaves the others", () => {
    assert.equal(withRunsXml(sheetXml, cells), sheetXml.replace(/<c r="A1"[^]*?<\/c>/, inline));
  });

  it("keeps the cell's plain markup when the inline string passes the room left", () => {
    const added = withRunsXml(sheetXml, cells).length - sheetXml.length;
    assert.equal(withRunsXml(sheetXml, cells, added).length - sheetXml.length, added);
    assert.equal(withRunsXml(sheetXml, cells, added - 1), sheetXml);
  });
});

const SEED = Number(process.env["CODED_TEXT_SEED"] ?? Date.now() % 100_000);
const TEXTS = 60;
const LONGEST = 8;
// Codes and their parts, XML's own characters, a control character, a line break and plain letters; a text starts
// with a letter so the engine reads none as a number or a formula.
const PIECES = ["_", "x", "X", "_x", "_X", "_x0041_", "_x005F_", "_X00e9_", "0", "F", "a", " ", "&", "<", '"', "\u0001", "\n"];

/** A sheet of `texts`, one a row, in column A. */
const sheetOf = (texts: readonly string[]): SpreadsheetSheet[] => [{ name: "S", data: texts.map((text) => [text]) }];

/** What SheetJS reads in column A of the Download of `texts`. */
function readBack(texts: readonly string[]): unknown[] {
  const book = XLSX.read(workbookFileBytes(sheetOf(texts), OPTIONS), { type: "array" });
  const sheet = book.Sheets[book.SheetNames[0] ?? ""] ?? {};
  return texts.map((_, row) => sheet[XLSX.utils.encode_cell({ r: row, c: 0 })]?.v);
}

describe("the Download of a text that reads as a code", () => {
  it("opens as itself, styled or not, and through the patch only when a written text needs it", () => {
    const texts = ["test_x0041_", "_x005F_", "a_X0041_b", "a\r_x0041_\u0001\n", "plain", "_x00G1_"];
    assert.deepEqual(readBack(texts), texts);
    const plain = sheetOf(["plain", "_x00G1_"]);
    const alone = new Uint8Array(XLSX.write(workbookForExcel(plain, OPTIONS), { type: "array", bookType: "xlsx" }));
    assert.equal(sheetXmlOf(workbookFileBytes(plain, OPTIONS), 1), sheetXmlOf(alone, 1));
    assert.doesNotMatch(sheetXmlOf(workbookFileBytes(plain, OPTIONS), 1), /inlineStr/);
    assert.equal(needsPatch(sheetOf(texts), OPTIONS), false);
    const styled: SpreadsheetSheet[] = [{ name: "S", data: [[{ v: "test_x0041_", s: { bold: true } }]] }];
    const xml = sheetXmlOf(workbookFileBytes(styled, OPTIONS), 1);
    assert.match(xml, /<c r="A1" s="\d+" t="inlineStr"><is><t xml:space="preserve">test_x005F_x0041_<\/t><\/is><\/c>/);
  });

  it("keeps a formula as SheetJS writes it", () => {
    const xml = sheetXmlOf(
      workbookFileBytes(
        sheetOf(["_x0041_"]).map((sheet) => ({ ...sheet, data: [["_x0041_", '="b_x0042_"']] })),
        OPTIONS,
      ),
      1,
    );
    assert.match(xml, /<c r="B1"[^>]*><f[^>]*>&quot;b_x0042_&quot;<\/f>/);
  });

  it("opens as itself when a formula written as its answer calculates it, with nothing else to patch", () => {
    const sheets: SpreadsheetSheet[] = [{ name: "S", data: [[{ v: '=LET(x,"_x00",x&"41_")' }]] }];
    assert.equal(needsPatch(sheets, OPTIONS), false);
    const book = XLSX.read(workbookFileBytes(sheets, OPTIONS), { type: "array" });
    assert.equal(book.Sheets["S"]?.["A1"]?.v, "_x0041_");
  });

  it("keeps a data table's formula on its first result cell", () => {
    const sheets: SpreadsheetSheet[] = [
      { name: "S", data: [[null, { v: '=C1&"_x0041_"' }, 0], [1], [2]], dataTables: [{ range: "A1:B3", columnInput: "C1" }] },
    ];
    const xml = sheetXmlOf(workbookFileBytes(sheets, OPTIONS), 1);
    assert.match(xml, /<c r="B2" t="str"><f t="dataTable"[^>]*\/><v>1_x0041_<\/v><\/c>/);
    assert.match(xml, /<c r="B3" t="inlineStr"><is><t xml:space="preserve">2_x005F_x0041_<\/t><\/is><\/c>/);
  });

  it(`opens as itself for generated texts (seed ${SEED})`, () => {
    forTrials(SEED, 1, (random) => {
      const texts = Array.from({ length: TEXTS }, () => `t${Array.from({ length: Math.floor(random() * LONGEST) }, () => pick(random, PIECES)).join("")}`);
      assert.deepEqual(readBack(texts), texts, `seed ${SEED}`);
    });
  });

  it("opens as itself through the tool call", async () => {
    const opened = await downloadedAndOpened(sheetOf(["test_x0041_", "_x005F_x0041_"]));
    assert.deepEqual(opened[0]?.data, [[{ v: "test_x0041_" }], [{ v: "_x005F_x0041_" }]]);
  });
});
