// Cell hyperlinks kept as HYPERLINK formulas, and print settings named. Rerun the generated run with
// XLSX_LINKS_SEED=<seed>.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import "../../src/engine/functions/index.js";
import { hyperlinksDropped, MAX_XLSX_HYPERLINKS, withImportedHyperlinks } from "../../src/core/xlsxHyperlinkImport.js";
import { printSettingsDropped } from "../../src/core/xlsxPrintSettings.js";
import { openedWorkbook } from "../../src/core/xlsxImport.js";
import { formulaTokens } from "../../src/engine/formulaTokens.js";
import { isRecord } from "../../src/engine/guards.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";
import { bytesFiles } from "./xlsxBooks.js";
import { pick, seededRandom } from "../engine/seededRandom.js";

const SEED = Number(process.env["XLSX_LINKS_SEED"] ?? "1540");
const TRIALS = 40;
const LONG = 256;

const sheet = (data: SpreadsheetSheet["data"]): SpreadsheetSheet => ({ name: "S", data });
const imported = (data: SpreadsheetSheet["data"], cells: Record<string, unknown>) => withImportedHyperlinks([sheet(data)], { S: cells });

describe("withImportedHyperlinks", () => {
  it("keeps a link on text, a number or a logical as HYPERLINK, with the cell's format and style", () => {
    const { sheets, report } = imported([[{ v: "Site", s: { bold: true } }, { v: 5, f: "0.0" }, { v: true }]], {
      A1: { t: "s", v: 'Site "x"', l: { Target: "https://e.example/?a=1&b=2" } },
      B1: { t: "n", v: 5, l: { Target: "#'Other'!A1" } },
      C1: { t: "b", v: true, l: { Target: "mailto:a@e.example" } },
    });
    assert.deepEqual(sheets[0]?.data, [
      [
        { v: '=HYPERLINK("https://e.example/?a=1&b=2","Site ""x""")', s: { bold: true } },
        { v: "=HYPERLINK(\"#'Other'!A1\",5)", f: "0.0" },
        { v: '=HYPERLINK("mailto:a@e.example",TRUE)' },
      ],
    ]);
    assert.deepEqual(report, { notKept: [] });
  });

  it("names a link on a formula, an error, a blank, past the cells loaded, or too long to hold", () => {
    const { sheets, report } = imported([[{ v: "=1+1" }, { v: "=#N/A" }, null, "x", "y"]], {
      A1: { t: "n", v: 2, f: "1+1", l: { Target: "https://f.example" } },
      B1: { t: "e", v: 42, l: { Target: "https://e.example" } },
      C1: { t: "z", l: { Target: "https://b.example" } },
      D1: { t: "s", v: "x", l: { Target: "h".repeat(LONG) } },
      E1: { t: "s", v: "y", l: { Target: "" } },
      A9: { t: "s", v: "far", l: { Target: "https://p.example" } },
      "!ref": "A1:E9",
    });
    assert.deepEqual(sheets[0]?.data, [[{ v: "=1+1" }, { v: "=#N/A" }, null, "x", "y"]]);
    assert.deepEqual(report.notKept, [{ sheet: "S", cells: ["A1", "B1", "C1", "D1", "E1", "A9"] }]);
    assert.equal(hyperlinksDropped(report), 'hyperlinks on formulas, blanks, errors or past the cells loaded ("S"!A1, "S"!B1, "S"!C1, "S"!D1, "S"!E1, "S"!A9)');
  });

  it("shows a number as the cell was imported, not SheetJS's raw serial", () => {
    const { sheets, report } = imported([[{ v: 1463, f: "yyyy-mm-dd" }, "x"]], {
      A1: { t: "n", v: 1, l: { Target: "https://d.example" } },
      B1: { t: "n", v: 2, l: { Target: "https://n.example" } },
    });
    assert.deepEqual(sheets[0]?.data, [[{ v: '=HYPERLINK("https://d.example",1463)', f: "yyyy-mm-dd" }, "x"]]);
    assert.deepEqual(report.notKept, [{ sheet: "S", cells: ["B1"] }]);
  });

  it("keeps a link on text past Excel's string limit, joining the text from strings that fit, a character never cut", () => {
    const long = `${"a".repeat(254)}😀${"b".repeat(300)}`;
    const { sheets, report } = imported([[long]], { A1: { t: "s", v: long, l: { Target: "https://e.example" } } });
    const expected = `=HYPERLINK("https://e.example","${"a".repeat(254)}"&"😀${"b".repeat(253)}"&"${"b".repeat(47)}")`;
    assert.deepEqual(sheets[0]?.data, [[{ v: expected }]]);
    assert.deepEqual(report.notKept, []);
  });

  it("does not keep a link whose formula would pass Excel's formula length, quotes doubled", () => {
    const quotes = '"'.repeat(4_100);
    const { sheets, report } = imported([[quotes, "x"]], {
      A1: { t: "s", v: quotes, l: { Target: "https://e.example" } },
      B1: { t: "s", v: "x".repeat(8_150), l: { Target: "https://e.example" } },
    });
    assert.deepEqual(sheets[0]?.data, [[quotes, "x"]]);
    assert.deepEqual(report.notKept, [{ sheet: "S", cells: ["A1", "B1"] }]);
  });

  it(`keeps ${MAX_XLSX_HYPERLINKS} links, counting only links kept`, () => {
    const count = MAX_XLSX_HYPERLINKS + 1;
    const data = Array.from({ length: count + 1 }, (_, row) => [row < count - 1 ? "=1" : 1]);
    const link = { Target: "https://e.example" };
    const cells = Object.fromEntries(
      data.map((_, row): [string, unknown] => [`A${row + 1}`, row < count - 1 ? { t: "n", v: 1, f: "1", l: link } : { t: "n", v: 1, l: link }]),
    );
    const { sheets, report } = imported(data, cells);
    assert.deepEqual(sheets[0]?.data.slice(-2), [[{ v: '=HYPERLINK("https://e.example",1)' }], [{ v: '=HYPERLINK("https://e.example",1)' }]]);
    assert.equal(report.notKept[0]?.cells.length, count - 1);
    const valid = Array.from({ length: count }, () => [1]);
    const capped = imported(valid, Object.fromEntries(valid.map((_, row): [string, unknown] => [`A${row + 1}`, { t: "n", v: 1, l: link }])));
    assert.deepEqual(capped.report.notKept, [{ sheet: "S", cells: [`A${count}`] }]);
  });

  it("keeps a linked date of a 1904 workbook on the same day", async () => {
    const worksheet = XLSX.utils.aoa_to_sheet([[1]]);
    const cell = worksheet["A1"];
    if (cell !== undefined) Object.assign(cell, { z: "yyyy-mm-dd", l: { Target: "https://d.example" } });
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, worksheet, "S");
    book.Workbook = { WBProps: { date1904: true } };
    const bytes = new Uint8Array(XLSX.write(book, { type: "array", bookType: "xlsx" }));
    const opened = await openedWorkbook({ file: "artifacts/d.xlsx" }, bytesFiles({ "d.xlsx": bytes }));
    const read = opened.sheets[0]?.data[0]?.[0];
    assert.equal(isRecord(read) ? read["v"] : read, '=HYPERLINK("https://d.example",1463)');
  });

  it("leaves a sheet alone without links, without a worksheet, or with malformed ones", () => {
    const data = [["a"]];
    assert.deepEqual(imported(data, { A1: { t: "s", v: "a" } }).sheets[0]?.data, data);
    assert.deepEqual(withImportedHyperlinks([sheet(data)], undefined).sheets[0]?.data, data);
    assert.deepEqual(imported(data, { A1: { t: "s", v: "a", l: { Target: 7 } }, ZZZZ0: { l: { Target: "x" } } }).sheets[0]?.data, data);
    assert.equal(hyperlinksDropped({ notKept: [] }), null);
  });
});

const parts = (map: Record<string, string>) => (part: string) => map[part] ?? "";
const WORKBOOK = (names: string) =>
  `<workbook><sheets><sheet name="S" sheetId="1" r:id="rId1"/><sheet name="T" sheetId="2" r:id="rId2"/></sheets>${names}</workbook>`;
const RELS = [1, 2].map((n) => `<Relationship Id="rId${n}" Type="x/worksheet" Target="worksheets/sheet${n}.xml"/>`).join("");

describe("printSettingsDropped", () => {
  it("names print areas, print titles and the sheets asking for more than a plain page", () => {
    const named =
      '<definedNames><definedName name="_xlnm.Print_Area" localSheetId="0">S!$A$1:$B$2</definedName><definedName name="_xlnm.Print_Titles" localSheetId="1">T!$1:$1</definedName><definedName name="Mine">S!$A$1</definedName></definedNames>';
    const setups = [
      '<pageSetup orientation="landscape"/>',
      '<pageSetup scale="80"/>',
      '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>',
      '<rowBreaks count="1"><brk id="5" max="16383" man="1"/></rowBreaks>',
      "<headerFooter><oddHeader>&amp;CReport</oddHeader></headerFooter>",
      '<printOptions gridLines="1"/>',
    ];
    setups.forEach((setup) => {
      const said = printSettingsDropped(
        parts({
          "xl/workbook.xml": WORKBOOK(named),
          "xl/_rels/workbook.xml.rels": `<Relationships>${RELS}</Relationships>`,
          "xl/worksheets/sheet2.xml": `<worksheet>${setup}</worksheet>`,
        }),
      );
      assert.equal(said, 'print settings (print area S!$A$1:$B$2; print titles T!$1:$1; page setup of "T")', setup);
    });
  });

  it("names nothing for margins, a plain page, empty headers, or no workbook", () => {
    const plain = [
      '<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/><pageSetup orientation="portrait" scale="100" paperSize="9"/>',
      "<headerFooter><oddHeader/><oddFooter></oddFooter></headerFooter><rowBreaks/>",
      '<headerFooter><oddHeader>&amp;C</oddHeader><oddFooter>&amp;L&amp;"Arial,Bold"&amp;12&amp;KFF0000 </oddFooter></headerFooter>',
      '<printOptions gridLines="0" headings="false"/>',
    ];
    plain.forEach((setup) => {
      const said = printSettingsDropped(
        parts({
          "xl/workbook.xml": WORKBOOK(""),
          "xl/_rels/workbook.xml.rels": `<Relationships>${RELS}</Relationships>`,
          "xl/worksheets/sheet1.xml": `<worksheet>${setup}</worksheet>`,
        }),
      );
      assert.equal(said, null, setup);
    });
    assert.equal(
      printSettingsDropped(() => ""),
      null,
    );
    assert.equal(printSettingsDropped(parts({ "xl/workbook.xml": "<workbook><definedNames><definedName" })), null);
  });
});

const TEXTS = ['Say "hi"', "日本語", "=not a formula", "a,b", "", " lead"];
const TARGETS = ['https://e.example/?q="x"&r=1', "#'My Sheet'!B2", "mailto:a@e.example", "file:///C:/a b.xlsx"];

/** The texts and the number a HYPERLINK formula is written with, unquoted. */
function argumentsOf(formula: string): string[] {
  return formulaTokens(formula.slice(1)).flatMap((token) => {
    if (token.kind === "text") return [token.text.slice(1, -1).replaceAll('""', '"')];
    return token.kind === "number" || token.text === "TRUE" || token.text === "FALSE" ? [token.text] : [];
  });
}

describe("links through SheetJS and back", () => {
  it(`gives each value cell's link back as HYPERLINK of the same target and value (XLSX_LINKS_SEED=${SEED})`, async () => {
    console.log(`XLSX_LINKS_SEED=${SEED}`);
    const random = seededRandom(SEED);
    const books = Array.from({ length: TRIALS }, () => {
      const value = pick<string | number | boolean>(random, [pick(random, TEXTS), Math.round(random() * 1e6) / 100, random() < 0.5]);
      return { value, target: pick(random, TARGETS) };
    });
    const opened = await Promise.all(
      books.map(async ({ value, target }) => {
        const worksheet = XLSX.utils.aoa_to_sheet([[value]]);
        const cell = worksheet["A1"];
        if (cell !== undefined) cell.l = { Target: target };
        const book = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(book, worksheet, "S");
        const bytes = new Uint8Array(XLSX.write(book, { type: "array", bookType: "xlsx" }));
        return openedWorkbook({ file: "artifacts/l.xlsx" }, bytesFiles({ "l.xlsx": bytes }));
      }),
    );
    books.forEach(({ value, target }, index) => {
      const cell = opened[index]?.sheets[0]?.data[0]?.[0];
      const formula = isRecord(cell) && typeof cell["v"] === "string" ? cell["v"] : "";
      const shown = typeof value === "boolean" ? String(value).toUpperCase() : String(value);
      assert.ok(formula.startsWith("=HYPERLINK("), formula);
      assert.deepEqual(argumentsOf(formula), [target, shown], formula);
    });
  });
});
