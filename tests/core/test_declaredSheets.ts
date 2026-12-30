import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import * as XLSX from "xlsx";
import { sheetListProblem } from "../../src/core/declaredSheets.js";
import { worksheetParts } from "../../src/core/xlsxDataTableImport.js";
import { openedSheetNames } from "../../src/core/xlsxImport.js";
import { worksheetNames } from "../../src/core/xlsxWorkbook.js";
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

/** `bytes` with the workbook part's markup passed through `edit`. */
function withWorkbookPart(bytes: Uint8Array, edit: (workbookXml: string) => string): Uint8Array {
  const { parts, partText } = zipParts(XLSX.CFB.read(bytes, { type: "array" }));
  const text = (part: string): string => (part === WORKBOOK_PART ? edit(partText(part)) : partText(part));
  return zipPackage(parts.map((part) => ({ name: part, content: new TextEncoder().encode(text(part)) })));
}

/** `bytes` with an extension in the workbook part holding `sheet` (a `<sheet>` element's markup). */
const withExtension = (bytes: Uint8Array, sheet: string): Uint8Array =>
  withWorkbookPart(bytes, (xml) => xml.replace("</workbook>", `<extLst><ext uri="{X}" xmlns:x="urn:x">${sheet}</ext></extLst></workbook>`));

const GHOST = '<x:sheet name="Ghost" sheetId="9" r:id="rId2"/>';
const REFUSED = /names sheets outside its sheet list/;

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
  it("refuse the workbook, which SheetJS would open with an extra sheet", async () => {
    const ghost = withExtension(book(), GHOST);
    assert.deepEqual(XLSX.read(ghost, { type: "array" }).SheetNames, ["Data", "Notes", "Ghost"]);
    await assert.rejects(openedSheetNames("artifacts/ghost.xlsx", ghost), REFUSED);
  });

  it("refuse it however the extra sheet is written: named like a listed one, or with no relationship", async () => {
    const cases = [withExtension(book(), '<x:sheet name="Data" sheetId="9" r:id="rId2"/>'), withExtension(book(), '<x:sheet name="Ghost"/>')];
    await Promise.all(cases.map((bytes) => assert.rejects(openedSheetNames("artifacts/ghost.xlsx", bytes), REFUSED)));
  });

  it("refuse a list SheetJS reads otherwise, such as a listed sheet it does not see", async () => {
    const tabbed = withWorkbookPart(book(), (xml) => xml.replace(/<sheet (name="Data")/, "<sheet\t$1"));
    await assert.rejects(openedSheetNames("artifacts/tabbed.xlsx", tabbed), REFUSED);
    // With an extension sheet too, SheetJS lists as many sheets as the list declares, though not the same ones.
    const swapped = withExtension(tabbed, GHOST);
    assert.equal(XLSX.read(swapped, { type: "array" }).SheetNames.length, 2);
    await assert.rejects(openedSheetNames("artifacts/swapped.xlsx", swapped), REFUSED);
  });

  it("open a workbook whose listed names are escaped, with nothing outside the list", async () => {
    const escaped = withWorkbookPart(book(), (xml) => xml.replace('name="Notes"', 'name="A_x005F_x0041_ &amp; &#x1F600;"'));
    assert.equal((await openedSheetNames("artifacts/escaped.xlsx", escaped)).length, 2);
  });

  it("are not read by the importers' part lookup", () => {
    const { partText } = partsOf(withExtension(book(), GHOST));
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

describe("sheetListProblem", () => {
  const listed = '<workbook><sheets><sheet name="A"/><sheet name="B"/></sheets></workbook>';

  it("passes a list SheetJS read alike, and a part with no list", () => {
    assert.equal(sheetListProblem(listed, 2), null);
    assert.equal(sheetListProblem("<workbook/>", 3), null);
  });

  it("refuses a sheet outside the list, or a count SheetJS read otherwise", () => {
    const outside = listed.replace("</workbook>", '<extLst><x:sheet name="C"/></extLst></workbook>');
    assert.equal(sheetListProblem(outside, 3), "its workbook part names sheets outside its sheet list");
    assert.equal(sheetListProblem(outside, 2), "its workbook part names sheets outside its sheet list", "SheetJS counted alike");
    assert.equal(sheetListProblem(listed, 3), "its workbook part names sheets outside its sheet list");
    assert.equal(sheetListProblem(listed, 1), "its workbook part names sheets outside its sheet list");
  });
});
