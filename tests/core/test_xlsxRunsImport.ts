import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  defaultFont,
  fontReadOnce,
  leavesRunsOut,
  runsOver,
  sharedRuns,
  sharedStringsPart,
  sheetRuns,
  withRuns,
  withSheetRuns,
  writesRuns,
  writtenRuns,
  type WrittenRun,
} from "../../src/core/xlsxRunsImport.js";
import { runStyleOver, untinted } from "../../src/core/xlsxRunStyle.js";
import { storedRunsOf } from "../../src/core/cellRuns.js";
import { fontOf } from "../../src/core/xlsxFontImport.js";
import type { ImportedFormat } from "../../src/core/xlsxStyleImport.js";
import type { CellStyle } from "../../src/core/cellStyle.js";
import * as XLSX from "xlsx";
import { rewrittenPackage } from "../../src/vue/xlsxPackage.js";

const LONG_TINT_DIGITS = 1_000;
const PLAIN = fontOf('<sz val="11"/><color theme="1"/><name val="Calibri"/><family val="2"/><scheme val="minor"/>');
/** A one-sheet .xlsx whose sheet data is `sheetData`, so SheetJS's own reading of it can be compared. */
function xlsxOf(sheetData: string): Uint8Array {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([["x"]]), "Sheet1");
  const written: unknown = XLSX.write(book, { type: "array", bookType: "xlsx" });
  const bytes = written instanceof ArrayBuffer ? new Uint8Array(written) : new Uint8Array();
  const path = "xl/worksheets/sheet1.xml";
  return rewrittenPackage(bytes, (read) => new Map([[path, (read(path) ?? "").replace(/<sheetData>[\s\S]*<\/sheetData>/, sheetData)]]));
}

const SHARED_REFERENCES = 500;

const runFont = (parts: string): ReturnType<typeof fontOf> => fontOf(`${parts}<rFont val="Calibri"/><family val="2"/><scheme val="minor"/>`);

describe("writtenRuns", () => {
  it("reads each run's font markup and text, references and _xHHHH_ characters decoded", () => {
    assert.deepEqual(writtenRuns('<r><t>Ho</t></r><r><rPr><b/></rPr><t xml:space="preserve">la &amp; &lt;b&gt;_x000a_&#233;</t></r>'), [
      { font: null, text: "Ho" },
      { font: "<b/>", text: "la & <b>\né" },
    ]);
  });

  it("gives null for a plain string, and leaves phonetic runs out", () => {
    assert.equal(writtenRuns("<t>plain</t>"), null);
    assert.equal(writtenRuns(""), null);
    assert.deepEqual(writtenRuns('<r><t>漢字</t></r><rPh sb="0" eb="2"><t>かんじ</t></rPh>'), [{ font: null, text: "漢字" }]);
    assert.deepEqual(writtenRuns("<r><rPr><i/></rPr></r>"), [{ font: "<i/>", text: "" }]);
  });
});

describe("sharedStringsPart and sharedRuns", () => {
  it("finds the part the relationships name, or none", () => {
    const rels =
      '<Relationships><Relationship Id="rId1" Type="http://x/relationships/styles" Target="styles.xml"/><Relationship Id="rId2" Type="http://x/relationships/sharedStrings" Target="sharedStrings.xml"/></Relationships>';
    assert.equal(sharedStringsPart(rels), "xl/sharedStrings.xml");
    assert.equal(sharedStringsPart("<Relationships/>"), null);
    assert.equal(sharedStringsPart(""), null);
  });

  it("reads each shared string's runs by index, and nothing from a part without runs", () => {
    assert.deepEqual(sharedRuns("<sst><si><t>a</t></si><si><r><t>b</t></r></si></sst>"), [null, [{ font: null, text: "b" }]]);
    assert.deepEqual(sharedRuns("<sst><si><t>a</t></si><si><t>row</t></si></sst>"), []);
    assert.equal(writesRuns('<row r="1"><c r="A1"/></row>'), false);
    assert.equal(writesRuns("<x:r>"), true);
  });
});

describe("runStyleOver", () => {
  it("sets the parts a run's font differs from its cell's in, each on or off", () => {
    assert.deepEqual(runStyleOver(runFont('<b/><sz val="11"/><color theme="1"/>'), null, PLAIN), { style: { bold: true }, lost: [] });
    assert.deepEqual(runStyleOver(runFont('<sz val="11"/><color theme="1"/>'), { bold: true, underline: "single", strike: true }, PLAIN), {
      style: { bold: false, strike: false, underline: "none" },
      lost: [],
    });
    assert.deepEqual(runStyleOver(runFont('<i/><u val="double"/><sz val="16"/><color rgb="FFFF0000"/>'), null, PLAIN), {
      style: { italic: true, underline: "double", color: "#ff0000", size: 16 },
      lost: [],
    });
  });

  it("reads a face against the cell's, or the default font's", () => {
    const georgia = fontOf('<sz val="11"/><rFont val="Georgia"/>');
    assert.deepEqual(runStyleOver(georgia, null, PLAIN).style, { font: "Georgia" });
    assert.deepEqual(runStyleOver(georgia, { font: "georgia" }, PLAIN).style, {});
    assert.deepEqual(runStyleOver(runFont('<sz val="11"/>'), { font: "Arial", size: 9 }, PLAIN).style, { font: "Calibri", size: 11 });
  });

  it("reads a face against a cell that names none as the default font's, and a font named like a missing value as any other", () => {
    const plainUndefined = fontOf('<sz val="11"/><name val="undefined"/>');
    assert.deepEqual(runStyleOver(fontOf('<sz val="11"/><rFont val="undefined"/>'), null, plainUndefined).style, {});
    assert.deepEqual(runStyleOver(fontOf('<sz val="11"/><rFont val="undefined"/>'), null, undefined).style, { font: "undefined", size: 11 });
  });

  it("reads a face or size a run's font leaves out as the default font's, not the cell's, and a run without one as the cell's", () => {
    const cell = { font: "Georgia", size: 24 };
    assert.deepEqual(runStyleOver(fontOf("<b/>"), cell, PLAIN).style, { bold: true, font: "Calibri", size: 11 });
    assert.deepEqual(runStyleOver(fontOf("<b/>"), cell, PLAIN), runStyleOver(fontOf('<b/><sz val="11"/><rFont val="Calibri"/>'), cell, PLAIN));
    assert.deepEqual(runStyleOver(fontOf('<sz val="24"/>'), cell, PLAIN).style, { font: "Calibri" });
    assert.deepEqual(runStyleOver(fontOf("<b/>"), null, PLAIN).style, { bold: true }, "the default font over a plain cell sets nothing");
    assert.deepEqual(runStyleOver(fontOf("<b/>"), cell, undefined).style, { bold: true }, "without a default font, nothing to read it as");
    assert.deepEqual(runsOver([{ font: null, text: "x" }], cell, PLAIN).runs, [{ t: "x" }]);
  });

  it("draws an automatic colour over a coloured cell in black, and keeps the cell's colour for a theme one", () => {
    assert.deepEqual(runStyleOver(runFont('<sz val="11"/>'), { color: "#00ff00" }, PLAIN).style, { color: "black" });
    assert.deepEqual(runStyleOver(runFont('<sz val="11"/><color rgb="FF00FF00"/>'), { color: "#00ff00" }, PLAIN).style, {});
    assert.deepEqual(runStyleOver(runFont('<sz val="11"/><color theme="4"/>'), null, PLAIN), { style: {}, lost: ["colour"] });
    const accented = fontOf('<sz val="11"/><color theme="4"/><name val="Calibri"/><family val="2"/><scheme val="minor"/>');
    assert.deepEqual(runStyleOver(runFont('<sz val="11"/><color theme="4"/>'), { color: "red" }, accented), { style: {}, lost: ["colour"] });
    assert.deepEqual(runStyleOver(runFont('<sz val="11"/><color theme="4"/>'), null, accented), { style: {}, lost: [] });
    assert.deepEqual(runStyleOver(runFont('<sz val="11"/><color theme="1"/>'), { color: "red" }, PLAIN), { style: { color: "black" }, lost: [] });
    assert.deepEqual(runStyleOver(runFont('<sz val="11"/><color theme="1" tint="0"/>'), { color: "red" }, PLAIN), { style: { color: "black" }, lost: [] });
    assert.deepEqual(runStyleOver(runFont('<sz val="11"/><color theme="1" tint="0.0"/>'), null, PLAIN), { style: {}, lost: [] });
    assert.deepEqual(runStyleOver(runFont('<sz val="11"/><color theme="1" tint="0.5"/>'), { color: "red" }, PLAIN), { style: {}, lost: ["colour"] });
    const longZero = runFont(`<sz val="11"/><color theme="1" tint="0.${"0".repeat(LONG_TINT_DIGITS)}"/>`);
    const cells: (CellStyle | null)[] = [null, { color: "red" }, { bold: true }, { color: "red" }];
    const overlays = cells.map((cell) => runStyleOver(longZero, cell, PLAIN).style);
    assert.deepEqual(overlays, [{}, { color: "black" }, { bold: false }, { color: "black" }], "a long zero tint is read once and the same under each format");
  });

  it("compares a run's font with each default font for itself, the same as fresh fonts, long parts included", () => {
    const long = "9".repeat(LONG_TINT_DIGITS);
    const markups = [
      `<b/><sz val="11"/><rFont val="F${long}"/><color theme="1" tint="0.${long}"/>`,
      '<sz val="11"/><rFont val="Calibri"/><color theme="1"/>',
      `<i/><color theme="1" tint="0.${long}"/>`,
    ];
    const plains = [`<sz val="11"/><name val="F${long}"/><color theme="1" tint="0.${long}"/>`, '<sz val="11"/><name val="Calibri"/><color theme="1"/>'];
    const cells: (CellStyle | null)[] = [null, { color: "red" }, { font: "Georgia" }, { size: 11 }];
    const runs = markups.map((markup) => fontOf(markup));
    const defaults = plains.map((markup) => fontOf(markup));
    const pairs = cells.flatMap((cell) => markups.flatMap((_, run) => plains.map((__, plain) => ({ cell, run, plain }))));
    pairs.concat(pairs).forEach(({ cell, run, plain }) => {
      const fresh = runStyleOver(fontOf(markups[run] ?? ""), cell, fontOf(plains[plain] ?? ""));
      assert.deepEqual(runStyleOver(runs[run] ?? fontOf(""), cell, defaults[plain]), fresh, `run ${run} over default ${plain}`);
    });
  });

  it("writes a zero tint as none, and leaves any other colour as it is", () => {
    assert.equal(untinted("1||0"), "1||");
    assert.equal(untinted("1||0.000"), "1||");
    assert.equal(untinted("|8|-0"), "|8|");
    assert.equal(untinted("1||0.5"), "1||0.5");
    assert.equal(untinted("1||"), "1||");
    assert.equal(untinted(""), "");
    assert.equal(untinted("1||x"), "1||x");
  });

  it("names a part a style cannot hold as not kept", () => {
    assert.deepEqual(runStyleOver(runFont('<sz val="11"/><vertAlign val="superscript"/>'), null, PLAIN), { style: {}, lost: ["font"] });
    assert.deepEqual(runStyleOver(fontOf('<sz val="11"/><rFont val="Bad;Name"/>'), null, PLAIN), { style: {}, lost: ["font"] });
    assert.deepEqual(runStyleOver(runFont('<sz val="500"/>'), null, PLAIN), { style: {}, lost: ["font"] });
    assert.deepEqual(runStyleOver(runFont('<sz val="11"/><vertAlign val="baseline"/>'), null, PLAIN), { style: {}, lost: [] });
    assert.deepEqual(runStyleOver(runFont('<sz val="11"/>'), null, undefined).style, { font: "Calibri", size: 11 });
  });
});

describe("sheetRuns, runsOver and withRuns", () => {
  const formats: ImportedFormat[] = [
    { style: null, lost: [] },
    { style: { bold: true }, lost: [] },
  ];
  const shared = sharedRuns('<sst><si><t>plain</t></si><si><r><t>a</t></r><r><rPr><b/><sz val="11"/></rPr><t>b</t></r></si></sst>');

  it("reads shared and inline strings' runs, each over its cell's format", () => {
    const markup =
      '<sheetData><row r="1"><c r="A1" t="s"><v>1</v></c><c r="B1" t="s"><v>0</v></c><c r="C1" s="1" t="inlineStr"><is><r><rPr><sz val="11"/></rPr><t>x</t></r></is></c><c r="D1"><v>2</v></c></row></sheetData>';
    assert.deepEqual(sheetRuns(markup, shared, formats, PLAIN), {
      cells: [
        { row: 0, col: 0, runs: [{ t: "a" }, { t: "b", s: { bold: true } }] },
        { row: 0, col: 2, runs: [{ t: "x", s: { bold: false } }] },
      ],
      lost: [],
    });
  });

  it("places a cell without an address after the one before it, as Excel reads it", () => {
    const markup =
      '<sheetData><row><c t="inlineStr"><is><r><rPr><b/></rPr><t>Test</t></r></is></c><c t="s"><v>1</v></c></row><row r="3"><c r="B3"/><c t="s"><v>1</v></c></row></sheetData>';
    assert.deepEqual(
      sheetRuns(markup, shared, formats, PLAIN).cells.map(({ row, col }) => [row, col]),
      [
        [0, 0],
        [0, 1],
        [2, 2],
      ],
    );
  });

  it("skips a cell outside a row or of another row, a shared index past the list, and one that is no string", () => {
    const markup =
      '<c t="s"><v>1</v></c><sheetData><row r="2"><c r="A2" t="s"><v>9</v></c><c r="A3" t="s"><v>1</v></c></row><row r="3"><c r="A3" t="s"><v>x</v></c><c r="B3" t="str"><v>a</v></c><c r="?" t="inlineStr"><is><r><t>a</t></r></is></c></row></sheetData>';
    assert.deepEqual(sheetRuns(markup, shared, formats, PLAIN), { cells: [], lost: [] });
    assert.deepEqual(runsOver([], null, PLAIN), { runs: [], lost: [] });
  });

  it("reads a shared string once for each format, however many cells name it", () => {
    const many = Array.from(
      { length: SHARED_REFERENCES },
      (_, row) => `<row r="${row + 1}"><c r="A${row + 1}" t="s"><v>1</v></c><c r="B${row + 1}" s="1" t="s"><v>1</v></c></row>`,
    );
    const { cells } = sheetRuns(`<sheetData>${many.join("")}</sheetData>`, shared, formats, PLAIN);
    assert.equal(cells.length, SHARED_REFERENCES * 2);
    assert.equal(new Set(cells.map(({ runs }) => runs)).size, 2);
    assert.deepEqual(cells[1]?.runs, [{ t: "a" }, { t: "b" }]);
  });

  it("reads a shared run's font once, and lays it over each format that names it", () => {
    const fontIn = fontReadOnce;
    const run = { font: '<b/><sz val="11"/><rFont val="Calibri"/>', text: "a" };
    assert.equal(fontIn(run, run.font), fontIn(run, run.font));
    assert.notEqual(fontIn(run, run.font), fontIn({ ...run }, run.font), "another run is read for itself");
    const reads = { count: 0 };
    const counted = (written: WrittenRun, font: string) => ((reads.count += 1), fontIn(written, font));
    assert.deepEqual(runsOver([run], null, PLAIN, counted).runs, [{ t: "a", s: { bold: true } }]);
    assert.deepEqual(runsOver([run], { bold: true }, PLAIN, counted).runs, [{ t: "a" }]);
    assert.equal(reads.count, 2, "runsOver reads each run's font through the reader it is given");
  });

  it("reads a shared run's font once across sheets, which share the run's object", () => {
    const sheetWith = (format: number) => `<sheetData><row r="1"><c r="A1" s="${format}" t="s"><v>1</v></c></row></sheetData>`;
    const [first] = sheetRuns(sheetWith(0), shared, formats, PLAIN).cells;
    const [second] = sheetRuns(sheetWith(1), shared, formats, PLAIN).cells;
    const boldRun = shared[1]?.[1];
    assert.ok(boldRun !== undefined && boldRun.font !== null);
    assert.equal(fontReadOnce(boldRun, boldRun.font), fontReadOnce(boldRun, boldRun.font));
    assert.deepEqual(
      [first?.runs, second?.runs],
      [
        [{ t: "a" }, { t: "b", s: { bold: true } }],
        [{ t: "a" }, { t: "b" }],
      ],
    );
  });

  it("reads a format however its number is spelled as one format, and a string's line ends once", () => {
    const spelled = ["0", "00", "000", "0.0"].map((format, row) => `<row r="${row + 1}"><c r="A${row + 1}" s="${format}" t="s"><v>0</v></c></row>`);
    const lineShared = sharedRuns(`<sst><si>${"<r><rPr><b/></rPr><t></t></r>".repeat(3)}<r><t>a\r</t></r><r><rPr><i/></rPr><t>\nb</t></r></si></sst>`);
    const { cells } = sheetRuns(`<sheetData>${spelled.join("")}</sheetData>`, lineShared, formats, PLAIN);
    assert.equal(new Set(cells.map(({ runs }) => runs)).size, 1, "one read for every spelling of format 0");
    assert.deepEqual(cells[0]?.runs, [{ t: "a" }, { t: "\nb", s: { italic: true } }], "the empty runs go with the carriage return");
  });

  it("names no part of a run that line ends leave without text", () => {
    const superscript = { font: '<sz val="11"/><vertAlign val="superscript"/>', text: "\r" };
    assert.deepEqual(runsOver([{ font: null, text: "a" }, superscript, { font: null, text: "\nb" }], null, PLAIN), {
      runs: [{ t: "a" }, { t: "\nb" }],
      lost: [],
    });
    assert.deepEqual(runsOver([superscript, { font: null, text: "b" }], null, PLAIN).lost, ["font"]);
  });

  it("reads a shared string in a format once for the whole workbook, however many sheets name it", () => {
    const sheetMarkup = (format: string) => `<sheetData><row r="1"><c r="A1" s="${format}" t="s"><v>1</v></c></row></sheetData>`;
    const [first, second, third] = ["1", "01", "0"].map((format) => sheetRuns(sheetMarkup(format), shared, formats, PLAIN).cells[0]?.runs);
    assert.equal(first, second, "two sheets in one format share one read");
    assert.notEqual(first, third, "another format is read for itself");
    const otherPlain = fontOf('<sz val="14"/><name val="Arial"/>');
    assert.notEqual(sheetRuns(sheetMarkup("1"), shared, formats, otherPlain).cells[0]?.runs, first, "another default font is another workbook");
  });

  it("reads a CRLF as LF, as SheetJS reads the cell's text, within a run and across two", () => {
    const markup =
      '<sheetData><row r="1"><c r="A1" t="inlineStr"><is><r><rPr><b/></rPr><t>a\r\nb\r</t></r><r><t>\nc</t></r></is></c><c r="B1" t="inlineStr"><is><r><t>a</t></r><r><rPr><b/></rPr><t>_x000D_</t></r><r><t>\nd</t></r></is></c></row></sheetData>';
    const [first, second] = sheetRuns(markup, [], formats, PLAIN).cells;
    assert.deepEqual(first?.runs, [{ t: "a\nb", s: { bold: true } }, { t: "\nc" }]);
    assert.deepEqual(second?.runs, [{ t: "a" }, { t: "\nd" }]);
    const data = XLSX.read(xlsxOf(markup), { type: "array" }).Sheets["Sheet1"];
    assert.equal(data?.["A1"]?.v, "a\nb\nc");
    assert.equal(data?.["B1"]?.v, "a\nd");
  });

  it("puts runs on the cells that hold their text, and leaves others", () => {
    const data = [[{ v: "ab" }, { v: "other" }, "ab", null], [{ v: '="12"' }]];
    const placed = [
      { row: 0, col: 0, runs: [{ t: "a" }, { t: "b" }] },
      { row: 0, col: 1, runs: [{ t: "x" }] },
      { row: 0, col: 2, runs: [{ t: "ab" }] },
      { row: 0, col: 3, runs: [{ t: "" }] },
      { row: 1, col: 0, runs: [{ t: "12" }] },
      { row: 5, col: 0, runs: [{ t: "z" }] },
    ];
    assert.deepEqual(withRuns(data, placed), [
      [{ v: "ab", runs: [{ t: "a" }, { t: "b" }] }, { v: "other" }, "ab", null],
      [{ v: '="12"', runs: [{ t: "12" }] }],
    ]);
  });

  const sharedRows = (formatsByRow: readonly number[]): string =>
    `<sheetData>${formatsByRow.map((format, row) => `<row r="${row + 1}"><c r="A${row + 1}" s="${format}" t="s"><v>1</v></c></row>`).join("")}</sheetData>`;
  const loadedRows = (count: number) => Array.from({ length: count }, () => [{ v: "ab" }]);
  const SHARED_SIZE = JSON.stringify([{ t: "a" }, { t: "b", s: { bold: true } }]).length;

  it("admits loaded cells while the budget has room for their saved runs, and closes it at the first that does not fit", () => {
    const budget = { left: SHARED_SIZE * 2 + 1, turnedAway: 0 };
    const { cells } = sheetRuns(sharedRows([0, 0, 0, 0]), shared, formats, PLAIN, { budget, data: loadedRows(4) });
    assert.deepEqual(
      cells.map(({ row }) => row),
      [0, 1],
    );
    assert.deepEqual(budget, { left: 0, turnedAway: 2 });
  });

  it("reads no cell past those loaded, and charges none", () => {
    const budget = { left: SHARED_SIZE * 2, turnedAway: 0 };
    const { cells } = sheetRuns(sharedRows([0, 1, 0]), shared, formats, PLAIN, { budget, data: loadedRows(1) });
    assert.deepEqual(
      cells.map(({ row }) => row),
      [0],
    );
    assert.deepEqual(budget, { left: SHARED_SIZE, turnedAway: 0 });
  });

  it("admits inline strings as shared ones, and does not count a plain inline string against the budget", () => {
    const inline = (row: number, body: string) => `<row r="${row}"><c r="A${row}" t="inlineStr"><is>${body}</is></c></row>`;
    const markup = `<sheetData>${inline(1, "<r><t>ab</t></r>")}${inline(2, "<t>plain</t>")}${inline(3, "<r><t>cd</t></r>")}</sheetData>`;
    const closed = { left: 0, turnedAway: 0 };
    assert.deepEqual(sheetRuns(markup, [], formats, PLAIN, { budget: closed, data: loadedRows(3) }).cells, []);
    assert.equal(closed.turnedAway, 2);
    const roomy = { left: Number.POSITIVE_INFINITY, turnedAway: 0 };
    const { cells } = sheetRuns(markup, [], formats, PLAIN, { budget: roomy, data: loadedRows(1) });
    assert.deepEqual(cells, [{ row: 0, col: 0, runs: [{ t: "ab" }] }], "an inline string past the cells loaded is not read");
  });

  it("names a sheet's rich text not kept when the budget turns a cell away, and keeps the cell's plain text", () => {
    const sheet = { name: "S", data: loadedRows(2) };
    const sources = (left: number) => ({ shared, formats, plain: PLAIN, budget: { left, turnedAway: 0 }, sharedHasRuns: true });
    const short = withSheetRuns(sheet, sharedRows([0, 1]), sources(SHARED_SIZE));
    assert.equal(short.runsLeftOut, true);
    assert.deepEqual(short.sheet.data[1], [{ v: "ab" }]);
    const roomy = withSheetRuns(sheet, sharedRows([0, 1]), sources(Number.POSITIVE_INFINITY));
    assert.equal(roomy.runsLeftOut, false);
    assert.equal(roomy.sheet.data.filter((row) => storedRunsOf(row[0]) !== undefined).length, 2);
  });

  it("names a loaded cell whose text is read otherwise, and not one past the cells loaded", () => {
    const placed = [{ row: 0, col: 0, runs: [{ t: "x" }] }];
    assert.equal(leavesRunsOut([[{ v: '=HYPERLINK("u","x")' }]], placed), true);
    assert.equal(leavesRunsOut([[]], placed), false);
    assert.equal(leavesRunsOut([], placed), false);
  });

  it("reads the default font, or none without a font list", () => {
    assert.equal(defaultFont('<styleSheet><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts></styleSheet>')?.face.name, "calibri");
    assert.equal(defaultFont("<styleSheet/>"), undefined);
  });
});
