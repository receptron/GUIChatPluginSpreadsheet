// The parts the .ods writer is made of, each against what reads it back: the stored zip (SheetJS's zip reader), dates
// and times (the import's odsDate.ts), text paragraphs (the import), number styles (SheetJS's style reader), formulas
// (the import's excelFormulaOfOds), function spellings (LibreOffice, function-names.json), and the reply's sentence.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as XLSX from "xlsx";
import { crc32, storedZip } from "../../src/core/storedZip.js";
import { odsCell, odsDateValue, odsParagraphs, odsTimeValue } from "../../src/core/odsCells.js";
import { odsDateSerial } from "../../src/core/odsDate.js";
import { odsNumberStyle } from "../../src/core/odsNumberStyle.js";
import { odsCellFormula, odsNameDefinition, odsSheetName } from "../../src/core/odsFormulaWrite.js";
import { excelFormulaOfOds } from "../../src/core/odsFormula.js";
import { isLibreOfficeFunction, odsFunctionName } from "../../src/core/odsFunctionNames.js";
import { odsShortfall } from "../../src/core/odsShortfall.js";
import { xmlText } from "../../src/core/odsXml.js";
import { odsTables } from "../../src/core/odsContent.js";
import { odsTableXml } from "../../src/core/odsTableWrite.js";
import { zipParts } from "../../src/core/zipParts.js";
import { odsFile } from "../../src/vue/odsDownload.js";
import { checkedOdsTables, openedOds } from "../../src/core/odsImport.js";
import { workbookImport } from "../../src/core/xlsxWorkbook.js";
import { readBook } from "./xlsxBooks.js";
import { excelStoredFormula } from "../../src/vue/xlsxFormula.js";
import { NO_CUSTOM_FUNCTIONS } from "agentcalc/internal/customFunctions";
import { isRecord } from "agentcalc/internal/guards";
import { expression } from "./formulaGenerator.js";
import { forTrials } from "./seededRandom.js";

const OPTIONS = { customFunctions: NO_CUSTOM_FUNCTIONS, preferDDMMYYYY: false };
const bytesOf = (text: string): Uint8Array => new TextEncoder().encode(text);
const seed = Number(process.env["ODS_WRITE_SEED"] ?? Date.now() % 1_000_000);

describe("storedZip", () => {
  it("computes the CRC-32 of the standard check input", () => {
    assert.equal(crc32(bytesOf("123456789")), 0xcbf43926);
    assert.equal(crc32(new Uint8Array()), 0);
  });

  it("writes the entries in the order given, the first stored at offset 38 as OpenDocument needs its mimetype", () => {
    const entries = [
      { path: "mimetype", content: bytesOf("application/vnd.oasis.opendocument.spreadsheet") },
      { path: "z.xml", content: bytesOf("<z/>") },
      { path: "a/b.xml", content: bytesOf("<a>東京</a>") },
    ];
    const zip = storedZip(entries);
    const MIMETYPE_OFFSET = 38;
    assert.equal(
      new TextDecoder().decode(zip.slice(MIMETYPE_OFFSET, MIMETYPE_OFFSET + entries[0]!.content.length)),
      "application/vnd.oasis.opendocument.spreadsheet",
    );
    assert.deepEqual(storedZip(entries), zip);
    const read = zipParts(XLSX.CFB.read(zip.slice(), { type: "array" }));
    entries.forEach(({ path }) => assert.ok(read.parts.includes(path), path));
    entries.forEach(({ path, content }) => assert.equal(read.partText(path), new TextDecoder().decode(content), path));
  });

  it("writes an empty archive as its end record alone", () => {
    const END_RECORD = [0x50, 0x4b, 0x05, 0x06];
    assert.deepEqual(Array.from(storedZip([]).slice(0, END_RECORD.length)), END_RECORD);
    assert.equal(storedZip([]).length, 22);
  });
});

describe("dates and times", () => {
  const SECONDS_PER_DAY = 86_400;
  it(`are read back by the import as the serial written (seed ${seed})`, () => {
    forTrials(seed, 2000, (random) => {
      const serial = Math.floor(random() * 80_000) + Math.floor(random() * SECONDS_PER_DAY) / SECONDS_PER_DAY;
      const read = odsDateSerial(odsDateValue(serial));
      assert.ok(read !== null && Math.abs(read - serial) < 1e-9, `${serial} → ${odsDateValue(serial)} → ${read}`);
    });
  });

  it("write the date alone at midnight, and a duration past a day in hours", () => {
    assert.equal(odsDateValue(45301), "2024-01-10");
    assert.equal(odsDateValue(45301.5), "2024-01-10T12:00:00");
    assert.equal(odsDateValue(0.25), "1899-12-30T06:00:00");
    assert.equal(odsTimeValue(0.5), "PT12H00M00S");
    assert.equal(odsTimeValue(1.5), "PT36H00M00S");
  });
});

describe("odsParagraphs", () => {
  it("writes lines, space runs, a leading space, tabs and carriage returns as OpenDocument keeps them", () => {
    assert.equal(odsParagraphs(" a  b\nc\td\r"), '<text:p><text:s/>a <text:s text:c="1"/>b</text:p><text:p>c<text:tab/>d&#13;</text:p>');
    assert.equal(odsParagraphs("trail \n "), "<text:p>trail<text:s/></text:p><text:p><text:s/></text:p>");
    assert.equal(odsParagraphs(""), "<text:p></text:p>");
    assert.equal(odsParagraphs("<&>"), "<text:p>&lt;&amp;&gt;</text:p>");
  });

  it("is read back by the import as the text written", () => {
    // Not a line of nothing but breaks: SheetJS's reader reads those paragraphs as "", where LibreOffice keeps them.
    const texts = [" lead", "two  spaces", "trail ", "a\nb", "a\n", "tab\there", "cr\r", "東京 😀", '<&>"', "   "];
    const { bytes } = odsFile([{ name: "S", data: texts.map((v) => [{ v }]) }], OPTIONS);
    const table = odsTables(zipParts(XLSX.CFB.read(bytes, { type: "array" })).partText("content.xml"))[0];
    const read = XLSX.read(bytes, { type: "array" }).Sheets["S"] ?? {};
    texts.forEach((text, row) => assert.equal(read[`A${row + 1}`]?.v, text, JSON.stringify(text)));
    assert.equal(table?.name, "S");
  });
});

describe("xmlText", () => {
  it("escapes markup and drops what XML cannot hold", () => {
    assert.equal(xmlText(`a<&>"'\u0001\u0000￾\uD800😀`), "a&lt;&amp;&gt;&quot;'😀");
    assert.equal(xmlText("\t\n\r"), "\t\n\r");
  });
});

/** A number as `code` shows it, and as the code SheetJS reads back from the file's style shows it. */
function shownBothWays(code: string, values: readonly number[]): [string[], string[]] {
  const { bytes } = odsFile([{ name: "S", data: values.map((v) => [{ v, f: code }]) }], OPTIONS);
  const sheet = XLSX.read(bytes, { type: "array", cellNF: true }).Sheets["S"] ?? {};
  const read = values.map((value, row) => {
    const format: unknown = sheet[`A${row + 1}`]?.z;
    return XLSX.SSF.format(typeof format === "string" ? format : "General", value);
  });
  return [values.map((value) => XLSX.SSF.format(code, value)), read];
}

describe("odsNumberStyle", () => {
  const SUPPORTED = [
    "0",
    "0.00",
    "#,##0",
    "#,##0.00",
    "0%",
    "0.00%",
    "0.00E+00",
    "0.0E+0",
    "$#,##0.00",
    "yyyy-mm-dd",
    "m/d/yyyy",
    "d-mmm-yy",
    "mmm yyyy",
    "dddd, mmmm d, yyyy",
    "dd/mm/yyyy",
    "h:mm",
    "h:mm:ss",
    "hh:mm AM/PM",
    "m/d/yyyy h:mm",
    "@",
    '"Total: "0',
    "\\$0.0",
    "(0)",
  ];
  const VALUES = [0, 1, 1234.5678, -42.25, 45301.75, 0.0001];

  SUPPORTED.forEach((code) =>
    it(`gives ${JSON.stringify(code)} a style SheetJS reads back to show numbers alike`, () => {
      assert.notEqual(odsNumberStyle(code), null);
      const [expected, read] = shownBothWays(code, VALUES);
      assert.deepEqual(read, expected);
    }),
  );

  it("gives no style to a format it cannot say, which then shows as General", () => {
    ["", "General", "[Red]0", "0.0#", "# ?/?", "[$-409]mmmm", "0;-0", "[h]:mm", "0.00_)", "**0"].forEach((code) =>
      assert.equal(odsNumberStyle(code), null, code),
    );
  });

  it("tells a value's type from its style: a date, a time, a percentage, or a number", () => {
    assert.equal(odsNumberStyle("yyyy-mm-dd")?.valueType, "date");
    assert.equal(odsNumberStyle("h:mm")?.valueType, "time");
    assert.equal(odsNumberStyle("0%")?.valueType, "percentage");
    assert.equal(odsNumberStyle("0.00")?.valueType, "float");
  });
});

/** An Excel stored formula with TRUE() and FALSE() read as the constants they are and a range ODS joins in one bracket
 *  spelled once: `Sheet!A1:Sheet!B2` as `Sheet!A1:B2`, `First:Last!A1:A1` as `First:Last!A1`. */
const normalised = (stored: string): string =>
  stored
    .replace(/\b(TRUE|FALSE)\(\)/g, "$1")
    .replace(/('(?:[^']|'')+'!|\b[A-Za-z_][\w.]*!)(\$?[A-Z]+\$?\d+):\1/g, "$1$2:")
    .replace(/(!\$?[A-Z]+\$?\d+):(\$?[A-Z]+\$?\d+)\b/g, (whole, first: string, last: string) => (first.slice(1) === last ? first : whole));

/** An OpenFormula formula as the import reads it, stored as Excel stores it. */
function readBack(formula: string): string | null {
  const excel = excelFormulaOfOds(formula);
  return excel === null ? null : excelStoredFormula(`=${excel.replace(/\b(TRUE|FALSE)\(\)/g, "$1")}`);
}

describe("odsCellFormula", () => {
  it(`writes generated formulas the import reads back as the formula Excel stores (seed ${seed})`, () => {
    let written = 0;
    forTrials(seed, 3000, (random) => {
      const stored = excelStoredFormula(`=${expression(random)}`);
      if (stored === null) return;
      const ods = odsCellFormula(stored, "Sheet1");
      if (ods === null) return;
      written += 1;
      assert.equal(normalised(readBack(ods.formula) ?? ""), normalised(stored), stored);
    });
    assert.ok(written > 1000, `only ${written} generated formulas written`);
  });

  it("reads a range chained after a 3-D cell back with the corners Excel stores (seed 78961)", () => {
    ["'FALSE:My Sheet'!C2:C2:D3*D1=#NAME?", "Data:Other!C2:C2:D3", "Data:Other!C2:E5:F6", "SUM(Data:Other!C2)"].forEach((stored) =>
      assert.equal(readBack(odsCellFormula(stored, "Sheet1")?.formula ?? ""), stored, stored),
    );
  });

  it("keeps the bracket of a range set apart, as LibreOffice writes it, not one reference on the left end's sheet (#1807)", () => {
    assert.equal(odsCellFormula("Data!A1:(B2)", "Sheet1")?.formula, "of:=[$Data.A1]:([.B2])");
    assert.equal(odsCellFormula("Data!A1:B2", "Sheet1")?.formula, "of:=[$Data.A1:.B2]");
    assert.deepEqual(odsNameDefinition("Data!$A$1:($B$2)", "Data"), { expression: "[$Data.$A$1]:([.$B$2])" });
  });

  it("writes a chain of whole rows or columns as LibreOffice writes it, each read back as stored (#1808)", () => {
    [
      ["Sheet2!E6=3:8:2", "[$Sheet2.E6]=[.3:.8]:2"],
      ["ROWS(3:4:5:6)", "ROWS([.3:.4]:[.5:.6])"],
      ["ROWS(1:2:3:4:5)", "ROWS([.1:.2]:[.3:.4]:5)"],
      ["COLUMNS(A:C:B)", "COLUMNS([.A:.C]:B)"],
      ["ROWS($3:8:$2)", "ROWS([.$3:.8]:$2)"],
      ["ROWS(Data!3:8:2)", "ROWS([$Data.3:.8]:2)"],
      ["SUM(A:B:C:D)", "SUM([.A:.B]:[.C:.D])"],
      ["SUM(A1:B2:C3)", "SUM([.A1]:[.B2]:[.C3])"],
    ].forEach(([stored = "", written]) => {
      const formula = odsCellFormula(stored, "Sheet1")?.formula;
      assert.equal(formula, `of:=${written}`, stored);
      assert.equal(readBack(formula ?? ""), stored, stored);
    });
  });

  it("writes a whole row beside a cell bare, as LibreOffice does, though Excel's download never holds one", () => {
    assert.equal(odsCellFormula("ROWS(A1:3:4)", "Sheet1")?.formula, "of:=ROWS([.A1]:[.3:.4])");
    assert.equal(odsCellFormula("ROWS(3:A1)", "Sheet1")?.formula, "of:=ROWS(3:[.A1])");
    assert.equal(odsCellFormula("ROWS((Data!A1):3:4)", "Sheet1")?.formula, "of:=ROWS(([$Data.A1]):[.3:.4])");
  });

  it("refuses a whole row or column left alone in a chain on a sheet: OpenFormula has no spelling for it", () => {
    assert.equal(odsCellFormula("ROWS(Data!3:8:Data!2)", "Sheet1"), null);
    assert.equal(odsCellFormula("ROWS(3:4:Data!5)", "Sheet1"), null);
  });

  it("refuses what OpenFormula cannot say: a name of another sheet, and what Excel cannot read", () => {
    assert.equal(odsCellFormula("Other!Rate", "Data"), null);
    assert.equal(odsCellFormula("First:Last!Rate", "Data"), null);
    assert.equal(odsCellFormula("SUM(", "Data"), null);
    assert.notEqual(odsCellFormula("Data!Rate", "Data"), null);
  });

  it("names the functions LibreOffice does not have, a spill among them", () => {
    assert.deepEqual(odsCellFormula("_xlfn.ANCHORARRAY(C3)+_xlfn.LAMBDA(1)", "Data")?.lacking.toSorted(), ["ANCHORARRAY", "LAMBDA"]);
    assert.deepEqual(odsCellFormula("SUM(A1)+_xlfn.XLOOKUP(1,A1:A2,B1:B2)", "Data")?.lacking, []);
  });

  it("says when implicit intersection would read the formula otherwise", () => {
    assert.equal(odsCellFormula("_xlfn.SEQUENCE(2)", "S")?.intersects, true);
    assert.equal(odsCellFormula("SUM(A1:A3)", "S")?.intersects, false);
  });
});

describe("odsSheetName and odsNameDefinition", () => {
  it("quotes a sheet name only when it is not a bare one", () => {
    assert.deepEqual(["Data", "My Sheet", "2024", "It's", "東京", "_x", "a.b"].map(odsSheetName), [
      "$Data",
      "$'My Sheet'",
      "$'2024'",
      "$'It''s'",
      "$東京",
      "$_x",
      "$'a.b'",
    ]);
  });

  it("defines a range by its address and anything else as an expression", () => {
    assert.deepEqual(odsNameDefinition("Data!$B$1", "Data"), { range: "$Data.$B$1" });
    assert.deepEqual(odsNameDefinition("Data!$A$4:$B$4", "Data"), { range: "$Data.$A$4:.$B$4" });
    assert.deepEqual(odsNameDefinition("0.5", "Data"), { expression: "0.5" });
    assert.deepEqual(odsNameDefinition("Other!A1+1", "Data"), { expression: "[$Other.A1]+1" });
    assert.equal(odsNameDefinition("(", "Data"), null);
  });
});

describe("odsCell", () => {
  it("writes an error result as its text, and a constant error as a formula but inside an array", () => {
    const DIV_ZERO = 7;
    assert.match(odsCell({ t: "e", v: DIV_ZERO }, "S").attributes, /^table:formula="of:=#DIV\/0!"/);
    assert.doesNotMatch(odsCell({ t: "e", v: DIV_ZERO }, "S", true).attributes, /table:formula/);
    assert.equal(odsCell({ t: "e", v: DIV_ZERO }, "S").content, "<text:p>#DIV/0!</text:p>");
  });

  it("writes the error a formula it cannot hold answers as that error's constant, still noting it kept as a value (#1808)", () => {
    const VALUE = 15;
    const errorCell = odsCell({ t: "e", v: VALUE, f: "ROWS(Data!3:8:Data!2)" }, "S");
    assert.match(errorCell.attributes, /^table:formula="of:=#VALUE!"/);
    assert.equal(errorCell.notes.keptAsValue, true);
    assert.doesNotMatch(odsCell({ t: "e", v: VALUE, f: "ROWS(Data!3:8:Data!2)" }, "S", true).attributes, /table:formula/);
    const numberCell = odsCell({ t: "n", v: 2, f: "ROWS(Data!3:8:Data!2)" }, "S");
    assert.doesNotMatch(numberCell.attributes, /table:formula/);
    assert.equal(numberCell.notes.keptAsValue, true);
    assert.match(odsCell({ t: "e", v: VALUE, f: "1/0" }, "S").attributes, /^table:formula="of:=1\/0"/);
  });

  it("writes a dated number as a date, with its shown text", () => {
    const cell = odsCell({ t: "n", v: 45301, z: "yyyy-mm-dd", w: "2024-01-10" }, "S");
    assert.equal(cell.attributes, 'office:value-type="date" office:date-value="2024-01-10"');
    assert.equal(cell.content, "<text:p>2024-01-10</text:p>");
  });
});

describe("odsFunctionName", () => {
  it("spells every function as LibreOffice did in function-names.json", () => {
    const parsed: unknown = JSON.parse(readFileSync(new URL("fixtures/ods/function-names.json", import.meta.url), "utf8"));
    const names = isRecord(parsed) && isRecord(parsed["names"]) ? parsed["names"] : {};
    const entries = Object.entries(names);
    assert.ok(entries.length > 500);
    entries.forEach(([excel, spelled]) => assert.equal(odsFunctionName(excel), spelled, excel));
    assert.equal(odsFunctionName("NOT.A.FUNCTION"), "NOT.A.FUNCTION");
  });

  it("tells a function LibreOffice has by its upper-case spelling", () => {
    assert.equal(isLibreOfficeFunction(odsFunctionName("SUM")), true);
    assert.equal(isLibreOfficeFunction(odsFunctionName("XLOOKUP")), true);
    assert.equal(isLibreOfficeFunction(odsFunctionName("LAMBDA")), false);
  });
});

describe("cells spanning others", () => {
  it("are written one by one when alike, so each keeps its span", () => {
    const sheets = [
      {
        name: "S",
        data: [
          [{ v: "=SEQUENCE(2)" }, { v: "=SEQUENCE(2)" }, { v: "x" }, { v: "x" }],
          [{ v: 1 }, { v: 1 }],
        ],
        merges: ["C1:C2", "D1:D2"],
      },
    ];
    const { bytes } = odsFile(sheets, OPTIONS);
    const content = zipParts(XLSX.CFB.read(bytes.slice(), { type: "array" })).partText("content.xml");
    assert.doesNotMatch(content, /-spanned="[^"]*"[^>]*number-columns-repeated|number-columns-repeated[^>]*-spanned=/);
    const merges = (XLSX.read(bytes, { type: "array" }).Sheets["S"]?.["!merges"] ?? []).map((range) => XLSX.utils.encode_range(range));
    assert.deepEqual(merges.toSorted(), ["C1:C2", "D1:D2"]);
    const parts = zipParts(XLSX.CFB.read(bytes.slice(), { type: "array" }));
    const opened = workbookImport(openedOds(readBook(bytes), parts, checkedOdsTables(parts)).workbook).sheets;
    assert.deepEqual(opened[0]?.arrayFormulas, ["A1:A1", "B1:B1"]);
  });

  it("keep each answer of an array formula ODS cannot hold in its own cell, spanning no matrix (#1808)", () => {
    const sheets = [
      { name: "S", data: [[{ v: "=IF({1;0},ROWS(Data!3:8:Data!2),42)" }, { v: "=IF({1;0},42,ROWS(Data!3:8:Data!2))" }]] },
      { name: "Data", data: [[{ v: 1 }]] },
    ];
    const { bytes } = odsFile(sheets, OPTIONS);
    const parts = zipParts(XLSX.CFB.read(bytes.slice(), { type: "array" }));
    const content = parts.partText("content.xml");
    assert.doesNotMatch(content, /matrix/);
    assert.match(content, /table:formula="of:=#VALUE!"/);
    const opened = workbookImport(openedOds(readBook(bytes), parts, checkedOdsTables(parts)).workbook).sheets;
    assert.deepEqual(
      opened[0]?.data.map((row) => row.map((cell) => (isRecord(cell) ? cell["v"] : cell))),
      [
        ["=#VALUE!", 42],
        [42, "=#VALUE!"],
      ],
    );
  });

  it("span an array formula's matrix only from an anchor holding a formula ODS can hold (#1808)", () => {
    const STYLES = { cellStyle: () => "ce1", columnStyle: () => "co1", rowStyle: () => "ro1" };
    const tableOf = (anchor: { t: string; v: number; f?: string }): string =>
      odsTableXml(
        {
          name: "S",
          cells: new Map([
            ["0,0", anchor],
            ["1,0", { t: "n", v: 2 }],
          ]),
          arrays: new Map([["0,0", { top: 0, left: 0, bottom: 1, right: 0 }]]),
          merges: [],
          columns: [],
          rows: [],
          hidden: false,
          namesXml: "",
        },
        STYLES,
        "ta1",
      ).xml;
    assert.match(tableOf({ t: "n", v: 1, f: "SEQUENCE(2)" }), /table:number-matrix-rows-spanned="2"/);
    [
      { t: "n", v: 1, f: "ROWS(Data!3:8:Data!2)" },
      { t: "n", v: 1 },
    ].forEach((anchor) => assert.doesNotMatch(tableOf(anchor), /matrix/, JSON.stringify(anchor)));
  });
});

describe("odsShortfall", () => {
  const NOTHING = { lacking: [], keptAsValues: [], generalCells: 0, droppedNames: [] };
  it("says nothing when the file keeps everything", () => {
    assert.equal(odsShortfall(NOTHING), "");
  });

  it("names what the file could not keep, part by part", () => {
    assert.equal(
      odsShortfall({ lacking: ["LAMBDA"], keptAsValues: ["Data!A1"], generalCells: 2, droppedNames: ["Far"] }),
      "LibreOffice has no LAMBDA, so it shows #NAME? there when it recalculates; 1 formula OpenFormula cannot hold kept as values (Data!A1); 2 number cells show in General, as ODS has no style here for its format; 1 name OpenFormula cannot define left out (Far)",
    );
  });
});
