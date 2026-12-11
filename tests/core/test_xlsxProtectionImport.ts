// Opening an .xlsx reads sheet protection back: the element's sheet flag and allowed actions, unlocked cells
// from styles.xml's cell formats, what is not kept named in the reply; and a protected download opened again.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { protectedSheet, unlockedFormats, withImportedProtection } from "../../src/core/xlsxProtectionImport.js";
import { xlsxProtectionNote } from "../../src/core/xlsxProtectionNote.js";
import { openedWorkbook } from "../../src/core/xlsxImport.js";
import { droppedFeatures } from "../../src/core/xlsxDropped.js";
import { mayEditCell } from "../../src/core/editableCell.js";
import { allowedActionsOf, protectionOf } from "../../src/core/sheetProtection.js";
import { xlsxBytes } from "../../src/vue/excelDownload.js";
import { NO_CUSTOM_FUNCTIONS } from "../../src/engine/customFunctions.js";
import type { SpreadsheetSheet } from "../../src/core/types.js";
import { bytesFiles } from "./xlsxBooks.js";

// Format 0 locked, 1 unlocked, 2 locked with a protection element saying so.
const STYLES = `<styleSheet><cellXfs count="3"><xf numFmtId="0"/><xf numFmtId="0" applyProtection="1"><protection locked="0"/></xf><xf applyProtection="1"><protection locked="1"/></xf></cellXfs></styleSheet>`;
const FORMATS = unlockedFormats(STYLES);
const SHEET: SpreadsheetSheet = {
  name: "S",
  data: [
    [1, 2, 3],
    [4, 5, 6],
    [7, 8, 9],
  ],
};

const worksheet = (protection: string, rows: string, cols = ""): string =>
  `<worksheet>${cols === "" ? "" : `<cols>${cols}</cols>`}<sheetData>${rows}</sheetData>${protection}</worksheet>`;

const opened = (xml: string, sheet: SpreadsheetSheet = SHEET) => protectedSheet(sheet, xml, FORMATS, false);

describe("unlockedFormats", () => {
  it("reads which cell formats are unlocked, in order", () => {
    assert.deepEqual(FORMATS, [false, true, false]);
    assert.deepEqual(unlockedFormats(""), []);
    assert.deepEqual(
      unlockedFormats(`<x:styleSheet><x:cellXfs><x:xf applyProtection="true"><x:protection locked="false"/></x:xf></x:cellXfs></x:styleSheet>`),
      [true],
    );
  });

  it("takes a format's own protection only with applyProtection on, else its cell style's", () => {
    const styles = [
      `<cellStyleXfs><xf/><xf><protection locked="0"/></xf></cellStyleXfs>`,
      `<cellXfs><xf><protection locked="0"/></xf><xf applyProtection="0"><protection locked="0"/></xf><xf xfId="1"/><xf xfId="1" applyProtection="1"/><xf xfId="9"/></cellXfs>`,
    ].join("");
    assert.deepEqual(unlockedFormats(`<styleSheet>${styles}</styleSheet>`), [false, false, true, false, false]);
  });
});

describe("protectedSheet", () => {
  it("leaves a sheet without protection, or with the element off, unprotected", () => {
    assert.equal(opened(worksheet("", `<row r="1"><c r="B1" s="1"/></row>`)), null);
    assert.equal(opened(worksheet(`<sheetProtection sheet="0" objects="1"/>`, "")), null);
  });

  it("protects with nothing unlocked as true", () => {
    const read = opened(worksheet(`<sheetProtection sheet="1" objects="1" scenarios="1"/>`, `<row r="1"><c r="A1" s="2"/></row>`));
    assert.equal(read?.sheet.protection, true);
    assert.deepEqual([read?.passworded, read?.options, read?.cut], [false, [], false]);
  });

  it("reads unlocked cells and the actions the element allows", () => {
    const xml = worksheet(
      `<sheetProtection sheet="1" insertRows="0" deleteColumns="false" deleteRows="1"/>`,
      `<row r="1"><c r="B1" s="1"/></row><row r="2"><c r="B2" s="1"/></row>`,
    );
    assert.deepEqual(opened(xml)?.sheet.protection, { unlocked: ["B1:B2"], allow: ["insertRows", "deleteColumns"] });
  });

  it("places rows and cells written without r after the last one, as Excel does", () => {
    const xml = worksheet(`<sheetProtection sheet="1"/>`, `<row><c s="0"/><c s="1"/></row><row><c/><c/><c s="1"/></row>`);
    assert.deepEqual(opened(xml)?.sheet.protection, { unlocked: ["B1", "C2"] });
  });

  it("leaves a cell or row whose r does not read, and elements that only start like a cell or row, locked", () => {
    const unreadable = worksheet(`<sheetProtection sheet="1"/>`, `<row r="1"><c r="notARef" s="1"/></row><row r="x"><c r="A2" s="1"/></row>`);
    assert.equal(opened(unreadable)?.sheet.protection, true);
    const lookalikes = worksheet(
      `<sheetProtection sheet="1"/>`,
      `<row r="1"><c:metadata r="A1" s="1"/><cx r="B1" s="1"/></row><rowBreaks><brk id="2"/></rowBreaks>`,
    );
    assert.equal(opened(lookalikes)?.sheet.protection, true);
    const offGrid = worksheet(
      `<sheetProtection sheet="1"/>`,
      `<row r="1"><c r="XFD1" s="0"/><c s="1"/><c r="XFE1" s="1"/></row><row r="1048577"><c r="A1048577" s="1"/></row>`,
    );
    assert.equal(opened(offGrid)?.sheet.protection, true);
    const otherRow = worksheet(`<sheetProtection sheet="1"/>`, `<row r="1"><c r="A0" s="1"/><c r="B0" s="1"/><c r="C2" s="1"/><c r="D1048577" s="1"/></row>`);
    assert.equal(opened(otherRow)?.sheet.protection, true);
  });

  it("ignores protection, rows and cells inside comments, and reads a value holding >", () => {
    const commented = worksheet(`<!-- <sheetProtection sheet="1"/> -->`, `<row r="1"><c r="B1" s="1"/></row>`);
    assert.equal(opened(commented), null);
    const xml = worksheet(
      `<sheetProtection sheet="1" algorithmName="a>b" hashValue="x"/>`,
      `<!-- <row r="1"><c r="A1" s="1"/></row> --><row r="1"><c r="B1" s="1"/></row>`,
    );
    assert.deepEqual(opened(xml)?.sheet.protection, { unlocked: ["B1"] });
    assert.deepEqual(unlockedFormats(`<cellXfs><!-- <xf applyProtection="1"><protection locked="0"/></xf> --><xf/></cellXfs>`), [false]);
  });

  it("reads attributes quoted with single quotes, as XML allows", () => {
    const xml = worksheet(`<sheetProtection sheet='1' insertRows = '0'/>`, `<row r='1'><c r='B1' s='1'/></row>`);
    assert.deepEqual(opened(xml)?.sheet.protection, { unlocked: ["B1"], allow: ["insertRows"] });
    assert.deepEqual(unlockedFormats(`<cellXfs><xf applyProtection='1'><protection locked='0'/></xf></cellXfs>`), [true]);
  });

  it("unlocks a column styled unlocked, except a cell or a formatted row that is locked", () => {
    const xml = worksheet(
      `<sheetProtection sheet="1"/>`,
      `<row r="2" s="2" customFormat="1"/><row r="3"><c r="C3" s="0"/></row>`,
      `<col min="3" max="3" style="1"/>`,
    );
    assert.deepEqual(opened(xml)?.sheet.protection, { unlocked: ["C1"] });
  });

  it("reads a boolean with whitespace around it, as xsd:boolean collapses it", () => {
    const xml = worksheet(`<sheetProtection sheet=" 1 " insertRows="\t0 "/>`, `<row r=" 1 "><c r="B1" s=" 1 "/></row>`);
    assert.deepEqual(opened(xml)?.sheet.protection, { unlocked: ["B1"], allow: ["insertRows"] });
    assert.deepEqual(unlockedFormats(`<cellXfs><xf applyProtection=" true "><protection locked=" 0 "/></xf></cellXfs>`), [true]);
  });

  it("lets a later <col> set the columns it overlaps with an earlier one", () => {
    const xml = worksheet(`<sheetProtection sheet="1"/>`, "", `<col min="1" max="3" style="1"/><col min="2" max="2" style="0"/>`);
    assert.deepEqual(opened(xml)?.sheet.protection, { unlocked: ["A:A", "C:C"] });
  });

  it("names a password and the options it cannot keep", () => {
    const xml = worksheet(
      `<sheetProtection algorithmName="SHA-512" hashValue="x" sheet="1" formatCells="0" sort="0" selectLockedCells="1" pivotTables="1"/>`,
      "",
    );
    const read = opened(xml);
    assert.equal(read?.passworded, true);
    assert.deepEqual(read?.options, ["formatCells", "sort", "selectLockedCells"]);
  });

  it("keeps pivotTables as an allowed action rather than an option not kept", () => {
    const read = opened(worksheet(`<sheetProtection sheet="1" pivotTables="0"/>`, ""));
    assert.deepEqual(read?.sheet.protection, { allow: ["pivotTables"] });
    assert.deepEqual(read?.options, []);
  });
});

describe("withImportedProtection and its note", () => {
  const parts: Record<string, string> = {
    "xl/workbook.xml": `<workbook><sheets><sheet name="S" sheetId="1" r:id="rId1"/><sheet name="T" sheetId="2" r:id="rId2"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://x/styles" Target="theStyles.xml"/></Relationships>`,
    "xl/theStyles.xml": STYLES,
    "xl/worksheets/sheet1.xml": worksheet(`<sheetProtection password="CC1A" sheet="1"/>`, `<row r="1"><c r="A1" s="1"/></row>`),
    "xl/worksheets/sheet2.xml": worksheet("", ""),
  };
  const partText = (part: string): string => parts[part] ?? "";

  it("protects the sheets the markup protects, through the styles part the relationships name", () => {
    const { sheets, report } = withImportedProtection([SHEET, { ...SHEET, name: "T" }], partText, new Set());
    assert.deepEqual(sheets[0]?.protection, { unlocked: ["A1"] });
    assert.equal(sheets[1]?.protection, undefined);
    assert.deepEqual(report, { protectedSheets: ["S"], passworded: ["S"], optionsNotKept: [], cut: [] });
    assert.match(xlsxProtectionNote(report), /^ Sheet protection was kept: "S"\. Passwords are not kept, so these sheets open protected without one: "S"\.$/);
  });

  it("says nothing when no sheet is protected", () => {
    assert.equal(xlsxProtectionNote({ protectedSheets: [], passworded: [], optionsNotKept: [], cut: [] }), "");
  });

  it("no longer lists sheet protection as dropped", () => {
    assert.deepEqual(droppedFeatures(["xl/worksheets/sheet1.xml"], partText), []);
  });
});

describe("a protected download opened again", () => {
  it("keeps every cell's lock and the allowed actions", async () => {
    const data = Array.from({ length: 6 }, (_, row) => Array.from({ length: 4 }, (__, col) => row * 4 + col));
    const sheets: SpreadsheetSheet[] = [
      { name: "Model", data, protection: { unlocked: ["B2:C3", "D5"], allow: ["insertRows", "deleteColumns"] } },
      { name: "Plain", data: [[1]] },
    ];
    const bytes = xlsxBytes(sheets, { customFunctions: NO_CUSTOM_FUNCTIONS, preferDDMMYYYY: false });
    const back = await openedWorkbook({ file: "artifacts/book.xlsx" }, bytesFiles({ "book.xlsx": bytes }));
    const [model, plain] = back.sheets;
    const before = protectionOf(sheets[0]);
    const after = protectionOf(model);
    data.forEach((cells, row) => cells.forEach((_, col) => assert.equal(mayEditCell(after, row, col), mayEditCell(before, row, col), `${row},${col}`)));
    assert.deepEqual([...allowedActionsOf(model)].toSorted(), ["deleteColumns", "insertRows"]);
    assert.equal(plain?.protection, undefined);
    assert.match(back.note, /Sheet protection was kept: "Model"\./);
    assert.doesNotMatch(back.note, /sheet protection,|sheet protection\./);
  });
});
