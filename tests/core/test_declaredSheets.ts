import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import * as XLSX from "xlsx";
import { onlyDeclaredSheets } from "../../src/core/declaredSheets.js";
import { worksheetParts } from "../../src/core/xlsxDataTableImport.js";
import { openedSheetNames } from "../../src/core/xlsxImport.js";
import { worksheetNames, type StoredXlsxWorkbook } from "../../src/core/xlsxWorkbook.js";
import { zipParts } from "../../src/core/zipParts.js";
import { zipPackage } from "./zipPackages.js";

const FIXTURES = new URL("./fixtures/", import.meta.url);
const XLSX_FILE = /\.xlsx$/;
const WORKBOOK_PART = "xl/workbook.xml";
const RELATIONSHIPS_PART = "xl/_rels/workbook.xml.rels";

/** A two-sheet workbook, `Data` and `Notes`, as SheetJS writes it. */
function book(): Uint8Array {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([["data"]]), "Data");
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([["notes"]]), "Notes");
  return new Uint8Array(XLSX.write(workbook, { type: "array", bookType: "xlsx" }));
}

/** `bytes` with an extension in the workbook part holding a `<sheet>` named `name`, pointing at the second sheet. */
function withExtensionSheet(bytes: Uint8Array, name: string): Uint8Array {
  const { parts, partText } = zipParts(XLSX.CFB.read(bytes, { type: "array" }));
  const extension = `<extLst><ext uri="{X}" xmlns:x="urn:x"><x:sheet name="${name}" sheetId="9" r:id="rId2"/></ext></extLst>`;
  const text = (part: string): string => (part === WORKBOOK_PART ? partText(part).replace("</workbook>", `${extension}</workbook>`) : partText(part));
  return zipPackage(parts.map((part) => ({ name: part, content: new TextEncoder().encode(text(part)) })));
}

interface FixtureOutcome {
  path: string;
  /** The sheets opened, or the refusal's message (some fixtures are refused for other reasons, by design). */
  opened: string[] | string;
  listed: string[];
}

/** What opening the fixture at `path` gives, beside the worksheets SheetJS lists. */
async function fixtureOutcome(path: string): Promise<FixtureOutcome> {
  const bytes = new Uint8Array(readFileSync(new URL(path, FIXTURES)));
  const listed = worksheetNames(XLSX.read(bytes, { type: "array" }));
  const opened = await openedSheetNames(`artifacts/${path}`, bytes).catch((error: unknown) => (error instanceof Error ? error.message : String(error)));
  return { path, opened, listed };
}

const partsOf = (bytes: Uint8Array): ReturnType<typeof zipParts> => zipParts(XLSX.CFB.read(bytes, { type: "array" }));

describe("sheets outside the workbook's sheet list", () => {
  it("are not opened, though SheetJS lists them", async () => {
    const ghost = withExtensionSheet(book(), "Ghost");
    assert.deepEqual(XLSX.read(ghost, { type: "array" }).SheetNames, ["Data", "Notes", "Ghost"]);
    assert.deepEqual(await openedSheetNames("artifacts/ghost.xlsx", ghost), ["Data", "Notes"]);
  });

  it("refuse the workbook when one is named like a listed sheet, whose cells SheetJS replaced", async () => {
    await assert.rejects(openedSheetNames("artifacts/ghost.xlsx", withExtensionSheet(book(), "Data")), /names sheets outside its sheet list/);
  });

  it("are not read by the importers' part lookup", () => {
    const { partText } = partsOf(withExtensionSheet(book(), "Ghost"));
    assert.deepEqual([...worksheetParts(partText(WORKBOOK_PART), partText(RELATIONSHIPS_PART)).keys()], ["Data", "Notes"]);
  });

  it("change nothing for a workbook in the fixtures", async () => {
    const paths = readdirSync(FIXTURES, { recursive: true, encoding: "utf8" }).filter((path) => XLSX_FILE.test(path));
    assert.ok(paths.length > 0);
    const outcomes = await Promise.all(paths.map(async (path) => fixtureOutcome(path)));
    outcomes.forEach(({ path, opened, listed }) => {
      assert.doesNotMatch(typeof opened === "string" ? opened : "", /outside its sheet list/, path);
      if (typeof opened !== "string") assert.deepEqual(opened, listed, path);
    });
  });
});

describe("onlyDeclaredSheets", () => {
  const read: StoredXlsxWorkbook = {
    SheetNames: ["A", "B", "Ghost"],
    Sheets: { A: {}, B: {}, Ghost: {} },
    Workbook: { Sheets: [{ Hidden: 0 }, { Hidden: 1 }, { Hidden: 0 }], Names: [{ Name: "x", Sheet: 1 }, { Name: "y", Sheet: 2 }, { Name: "z" }] },
  };

  it("keeps the listed sheets, their visibility, and the names not scoped to a dropped sheet", () => {
    assert.deepEqual(onlyDeclaredSheets(read, ["A", "B"]), {
      SheetNames: ["A", "B"],
      Sheets: { A: {}, B: {} },
      Workbook: { Sheets: [{ Hidden: 0 }, { Hidden: 1 }], Names: [{ Name: "x", Sheet: 1 }, { Name: "z" }] },
    });
  });

  it("leaves a workbook with no sheet list, or nothing outside it, as read", () => {
    assert.equal(onlyDeclaredSheets(read, []), read);
    assert.equal(onlyDeclaredSheets(read, ["A", "B", "Ghost"]), read);
  });

  it("refuses a list SheetJS's does not start with", () => {
    assert.equal(onlyDeclaredSheets(read, ["B", "A"]), "its workbook part names sheets outside its sheet list");
  });
});
